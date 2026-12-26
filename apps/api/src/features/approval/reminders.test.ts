// T-036: drafts waiting for approval are reminded after
// APPROVAL_REMINDER_WORKING_HOURS working hours and escalated to admins after
// APPROVAL_ESCALATE_HOURS (AC-F030-4), by the every-minute cron job.
import {
  APPROVAL_ESCALATE_HOURS,
  APPROVAL_REMINDER_WORKING_HOURS,
  RETRY_DELAYS_SECONDS,
} from "@ce/core/constants";
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { draftReminders, drafts, eq, settings } from "@ce/db";
import { describe, expect, it } from "vitest";
import { CRON_JOBS } from "../../cron/index.ts";
import { approveDraft } from "./approve.ts";
import { editDraft } from "./changes.ts";
import {
  approvalContext,
  approverFor,
  clock,
  db,
  eventsOfType,
  runHandlers,
  useApproval,
  waitingDraft,
} from "./fixtures/approval.ts";
import { remindApprovers, reminderTimes } from "./reminders.ts";
import { addWorkingHours } from "./working-hours.ts";

useApproval();

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });

async function reminderOf(draftId: string) {
  const [row] = await db()
    .forInstance()
    .select(draftReminders, { where: eq(draftReminders.draftId, draftId) });
  return row ?? null;
}

async function sweep(workspaceId: Parameters<typeof approverFor>[0]) {
  return await remindApprovers(approvalContext(approverFor(workspaceId)).runtime, logger);
}

describe("approval reminders", () => {
  it("AC-F030-4 reminds the approver after the working hours, then tells admins after APPROVAL_ESCALATE_HOURS", async () => {
    const replied = await waitingDraft();
    await runHandlers(replied.workspaceId, ["draft.created"]);
    const row = await reminderOf(replied.draftId);
    expect(row).not.toBeNull();
    const since = row?.waitingSince ?? 0;
    expect(row).toMatchObject({
      draftWorkspaceId: replied.workspaceId,
      remindAt: addWorkingHours(since, APPROVAL_REMINDER_WORKING_HOURS),
      escalateAt: since + APPROVAL_ESCALATE_HOURS * MS_PER_HOUR,
    });

    clock.set((row?.remindAt ?? 0) - 1);
    expect(await sweep(replied.workspaceId)).toBe(0);
    clock.set(row?.remindAt ?? 0);
    expect(await sweep(replied.workspaceId)).toBe(1);
    const [reminded] = await eventsOfType(replied.workspaceId, ["draft.approval_reminded"]);
    expect(reminded?.payload).toMatchObject({
      draftId: replied.draftId,
      approverId: "usr_owner",
      waitingSince: since,
    });
    expect(await sweep(replied.workspaceId)).toBe(0);

    clock.set(row?.escalateAt ?? 0);
    expect(await sweep(replied.workspaceId)).toBe(1);
    const [escalated] = await eventsOfType(replied.workspaceId, ["draft.approval_escalated"]);
    expect(escalated?.payload).toMatchObject({
      draftId: replied.draftId,
      version: replied.version,
    });
    expect(await reminderOf(replied.draftId)).toBeNull();
  });

  it("CR-156 counts the working hours in the workspace's own send window, once an admin changed it", async () => {
    const replied = await waitingDraft();
    const window = { days: ["sat", "sun"], start: "10:00", end: "12:00" };
    const database = db();
    await database.batch([
      database
        .forWorkspace(replied.workspaceId)
        .insert(settings, { section: "send_window", value: window, updatedBy: null }),
    ]);
    await runHandlers(replied.workspaceId, ["draft.created"]);
    const row = await reminderOf(replied.draftId);
    const since = row?.waitingSince ?? 0;
    expect(row?.remindAt).toBe(addWorkingHours(since, APPROVAL_REMINDER_WORKING_HOURS, window));
    expect(row?.remindAt).not.toBe(addWorkingHours(since, APPROVAL_REMINDER_WORKING_HOURS));
  });

  it("AC-F030-4 an approved draft leaves the schedule; one that stopped waiting is dropped when due", async () => {
    const approved = await waitingDraft();
    await runHandlers(approved.workspaceId, ["draft.created"]);
    await approveDraft(approvalContext(approverFor(approved.workspaceId)), {
      draftId: approved.draftId,
      version: approved.version,
    });
    expect(await reminderOf(approved.draftId)).toBeNull();

    const redrafted = await waitingDraft();
    await runHandlers(redrafted.workspaceId, ["draft.created"]);
    const database = db();
    await database.batch([
      database
        .forWorkspace(redrafted.workspaceId)
        .update(drafts, { status: "drafting" }, eq(drafts.id, redrafted.draftId)),
    ]);
    clock.set((await reminderOf(redrafted.draftId))?.dueAt ?? 0);
    expect(await sweep(redrafted.workspaceId)).toBe(0);
    expect(await reminderOf(redrafted.draftId)).toBeNull();
    expect(await eventsOfType(redrafted.workspaceId, ["draft.approval_reminded"])).toEqual([]);
  });

  it("CR-139 a draft waiting for input starts its reminders once a person's edit makes it approvable", async () => {
    const replied = await waitingDraft();
    const database = db();
    await database.batch([
      database
        .forWorkspace(replied.workspaceId)
        .update(
          drafts,
          { status: "needs_input", statusReason: "check_failed" },
          eq(drafts.id, replied.draftId),
        ),
    ]);
    expect(await reminderOf(replied.draftId)).toBeNull();
    await editDraft(approvalContext(approverFor(replied.workspaceId)), {
      draftId: replied.draftId,
      version: replied.version,
      body: "Hi Priya,\n\nYes, it works with QuickBooks Online.\n\nSam",
    });
    expect(await reminderOf(replied.draftId)).toMatchObject({ waitingSince: clock.now() });
  });

  it("AC-F030-4 the reminder job runs every minute with the cron's other jobs", () => {
    expect(Object.keys(CRON_JOBS["* * * * *"] ?? {})).toContain("approval_reminders");
  });

  it("AC-F030-4 CR-139 escalation waits for the reminder when the working hours outlast APPROVAL_ESCALATE_HOURS", () => {
    // Friday 17:00 UTC: four working hours end on Monday, after APPROVAL_ESCALATE_HOURS.
    const friday = Date.UTC(2026, 10, 20, 17);
    const times = reminderTimes(friday);
    expect(times.remindAt).toBeGreaterThan(friday + APPROVAL_ESCALATE_HOURS * MS_PER_HOUR);
    expect(times.escalateAt).toBe(times.remindAt);
    expect(times.dueAt).toBe(times.remindAt);
  });

  it("CR-139 two runs at once remind the approver once", async () => {
    const replied = await waitingDraft();
    await runHandlers(replied.workspaceId, ["draft.created"]);
    const row = await reminderOf(replied.draftId);
    clock.set(row?.remindAt ?? 0);
    await Promise.all([sweep(replied.workspaceId), sweep(replied.workspaceId)]);
    expect(await eventsOfType(replied.workspaceId, ["draft.approval_reminded"])).toHaveLength(1);
  });
});

describe("working hours", () => {
  it("AC-F030-4 counts only the send window's days and hours", () => {
    const at = (day: number, hour: number, minute = 0) => Date.UTC(2026, 10, day, hour, minute);
    // Monday 9:00 plus 4 hours: Monday 13:00.
    expect(addWorkingHours(at(16, 9), 4)).toBe(at(16, 13));
    // Tuesday 06:00, before the day opens: 08:00 plus 4 hours.
    expect(addWorkingHours(at(17, 6), 4)).toBe(at(17, 12));
    // Friday 16:00: 1.5 hours on Friday, 2.5 on Monday from 08:00.
    expect(addWorkingHours(at(20, 16), 4)).toBe(at(23, 10, 30));
    // Saturday noon: Monday 08:00 plus 4 hours.
    expect(addWorkingHours(at(21, 12), 4)).toBe(at(23, 12));
    // A day with no working hours counts plain hours.
    expect(addWorkingHours(at(16, 9), 4, { days: [], start: "08:00", end: "17:30" })).toBe(
      at(16, 13),
    );
  });

  it("CR-139 a row that fails every run is dropped after RETRY_DELAYS_SECONDS failures", async () => {
    const { workspaceId } = await waitingDraft();
    const draftId = newId("drf");
    const now = clock.now();
    const database = db();
    // A workspace id that does not read fails the row in every run.
    await database.batch([
      database.forInstance().insert(draftReminders, {
        draftId,
        draftWorkspaceId: "not-a-workspace",
        waitingSince: now,
        remindAt: now,
        escalateAt: null,
        dueAt: now,
      }),
    ]);
    for (let run = 1; run < RETRY_DELAYS_SECONDS.length; run += 1) {
      await sweep(workspaceId);
      expect((await reminderOf(draftId))?.failures).toBe(run);
      clock.advance(MS_PER_HOUR);
    }
    await sweep(workspaceId);
    expect(await reminderOf(draftId)).toBeNull();
  });
});
