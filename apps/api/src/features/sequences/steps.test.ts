// T-039: sending an enrolment's steps (F-032): follow-ups in the first
// email's thread, versions, pacing, retries and the Workflow's check limit.
// Local D1, R2 and the mailbox's coordinator with the fake SMTP and IMAP
// servers and a fake clock; no real mail host is reached.
import {
  RETRY_DELAYS_SECONDS,
  SEND_SPACING_MAX_SECONDS,
  SEND_SPACING_MIN_SECONDS,
  SEQUENCE_CHECKS_MAX,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_SECOND } from "@ce/core/time";
import { describe, expect, it, onTestFinished } from "vitest";
import {
  coordinatorOverrides,
  setCoordinatorOverrides,
} from "../../objects/mailbox-coordinator/overrides.ts";
import { saveVersion } from "./definitions.ts";
import {
  check,
  clock,
  drive,
  enrolled,
  enrollmentEvents,
  enrollmentNow,
  logger,
  moveToMonday,
  provisionedWorkspace,
  runtime,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { stopEnrollment } from "./transitions.ts";

useSend();

function headerOf(raw: string, name: string): string | null {
  const match = new RegExp(`^${name}: (.*)$`, "im").exec(raw);
  return match?.[1]?.trim() ?? null;
}

async function setup() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  return { workspaceId, mailbox, sequenceId };
}

describe("sending the steps", () => {
  it("AC-F032-4 follow-ups reply in the first email's thread, and the enrolment completes", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    expect(await drive(row)).toEqual({ status: "completed", checks: 3 });
    const [first, second] = servers.submissions(mailbox.address);
    if (first === undefined || second === undefined) throw new Error("expected two steps");
    const firstId = headerOf(first.raw, "Message-ID");
    expect(headerOf(first.raw, "Subject")).toBe("Northwind supplier payments");
    expect(headerOf(second.raw, "Subject")).toBe("Re: Northwind supplier payments");
    expect(headerOf(second.raw, "In-Reply-To")).toBe(firstId);
    expect(headerOf(second.raw, "References")).toBe(firstId);
    expect(second.recipients).toEqual([row.address]);
    const done = await enrollmentNow(row);
    expect(done).toMatchObject({ status: "completed", stepsSent: 2, sendAttempts: 0 });
    expect((await enrollmentEvents(workspaceId)).map((event) => event.type)).toEqual([
      "enrollment.started",
      "enrollment.completed",
    ]);
  });

  it("AC-F032-4 an edit creates a new version that new enrolments use; running ones keep theirs", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const before = await enrolled(mailbox, sequenceId);
    await saveVersion(
      runtime(),
      workspaceId,
      sequenceId,
      {
        basedOn: 1,
        name: "Supplier payments, shorter",
        steps: [
          { delayDays: 0, subject: "Quick question for {{company}}", body: "Hi {{first_name}}." },
        ],
      },
      "usr_owner",
    );
    const after = await enrolled(mailbox, sequenceId);
    expect([before.sequenceVersion, after.sequenceVersion]).toEqual([1, 2]);
    await check(before);
    clock.advance(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
    await check(after);
    const subjects = servers
      .submissions(mailbox.address)
      .map((each) => headerOf(each.raw, "Subject"));
    expect(subjects).toEqual(["Northwind supplier payments", "Quick question for Northwind"]);
    // The new version has one step: its enrolment completes; the old one still has a follow-up.
    expect(await check(after, 2)).toEqual({ done: true, status: "completed" });
    expect((await check(before, 2)).done).toBe(false);
  });

  it("waits for the mailbox's next slot when pacing defers a step, with the same key", async () => {
    const { mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const first = await enrolled(mailbox, sequenceId);
    const second = await enrolled(mailbox, sequenceId);
    await check(first);
    const deferred = await check(second);
    expect(deferred.done).toBe(false);
    if (deferred.done) return;
    expect(deferred.waitMs).toBeGreaterThan(0);
    expect(deferred.waitMs).toBeLessThanOrEqual(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
    clock.advance(deferred.waitMs);
    expect(await check(second, 2)).toEqual({ done: false, waitMs: 0 });
    expect(servers.submissions(mailbox.address)).toHaveLength(2);
  });

  it("AC-F021-2 CR-201 a follow-up goes before new first emails that wait for their slots", async () => {
    // The same gap each time: after uneven ones a first email may fit between two slots.
    const overrides = coordinatorOverrides();
    setCoordinatorOverrides({ ...overrides, random: () => 0.5 });
    onTestFinished(() => void setCoordinatorOverrides(overrides));
    const { mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const running = await enrolled(mailbox, sequenceId);
    await check(running);
    clock.advance(3 * MS_PER_DAY);
    await check(await enrolled(mailbox, sequenceId));
    // Behind that one, three wait: the last at least three of the shortest gaps away.
    await check(await enrolled(mailbox, sequenceId));
    await check(await enrolled(mailbox, sequenceId));
    const last = await enrolled(mailbox, sequenceId);
    const before = await check(last);
    const followUp = await check(running, 2);
    if (before.done || followUp.done) throw new Error("expected both to wait");
    expect(before.waitMs).toBeGreaterThanOrEqual(3 * SEND_SPACING_MIN_SECONDS * MS_PER_SECOND);
    // It takes the very next slot, at most one longest gap away.
    expect(followUp.waitMs).toBeLessThanOrEqual(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
    clock.advance(followUp.waitMs);
    expect(await check(running, 3)).toMatchObject({ done: true, status: "completed" });
    expect(await enrollmentNow(last)).toMatchObject({ stepsSent: 0 });
  });

  it("retries a step the provider turned back for now; holds it after the last retry, and goes on later (CR-220)", async () => {
    const { mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    servers.failNext("smtp", "unavailable");
    expect(await check(row)).toEqual({
      done: false,
      waitMs: (RETRY_DELAYS_SECONDS[0] ?? 0) * MS_PER_SECOND,
    });
    expect(await check(row, 2)).toEqual({ done: false, waitMs: 0 });
    expect(await enrollmentNow(row)).toMatchObject({ stepsSent: 1, sendAttempts: 0 });

    const failing = await enrolled(mailbox, sequenceId);
    for (let attempt = 0; attempt <= RETRY_DELAYS_SECONDS.length; attempt += 1) {
      servers.failNext("smtp", "unavailable");
      clock.advance(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
      await check(failing, attempt + 1);
    }
    const held = await enrollmentNow(failing);
    expect(held).toMatchObject({ status: "paused", pauseReason: "sending_blocked" });
    clock.set(held.resumeAt ?? 0);
    moveToMonday(9);
    await check(failing, RETRY_DELAYS_SECONDS.length + 2);
    expect(await enrollmentNow(failing)).toMatchObject({ status: "active", stepsSent: 1 });
  });

  it("stops as expired when its Workflow reaches SEQUENCE_CHECKS_MAX", async () => {
    const { mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    expect(await check(row, SEQUENCE_CHECKS_MAX + 1)).toEqual({ done: true, status: "stopped" });
    expect(await enrollmentNow(row)).toMatchObject({ stopReason: "expired" });
  });

  it("an enrolment that no longer exists, or has ended, is done", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    const missing = { ...row, id: newId("enr") };
    expect(await check(missing)).toEqual({ done: true, status: "missing" });
    await stopEnrollment(
      {
        runtime: runtime(),
        logger,
        cause: { correlationId: newId("cor"), causationId: null, actor: "usr_owner" },
      },
      row,
      "stopped_by_person",
    );
    expect(await check(row)).toEqual({ done: true, status: "stopped" });
    expect(await enrollmentNow(row)).toMatchObject({
      workspaceId,
      stopReason: "stopped_by_person",
    });
  });
});
