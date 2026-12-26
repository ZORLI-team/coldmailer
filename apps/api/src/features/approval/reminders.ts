/**
 * Approval reminders (AC-F030-4): a draft that waits for approval is
 * scheduled in `draft_reminders` when it starts waiting (`draft.created`
 * with `needs_approval`, an undo, a send that could not go out). A job of
 * the every-minute Cron Trigger takes the due rows, earliest first, at most
 * APPROVAL_REMINDERS_PER_SWEEP a run: after APPROVAL_REMINDER_WORKING_HOURS
 * working hours it emits `draft.approval_reminded` (for the approver), after
 * APPROVAL_ESCALATE_HOURS `draft.approval_escalated` (for the workspace's
 * admins); notifications (T-038) deliver them. The escalation never comes
 * before the reminder (CR-139). A draft that no longer waits, or whose
 * workspace is archived, leaves the schedule. Each due row is claimed
 * before its events are made, so overlapping runs never send one twice. A
 * row that fails is tried again at its claimed time and dropped, logged,
 * after RETRY_DELAYS_SECONDS failures in a row (CR-139).
 */
import {
  RETRY_DELAYS_SECONDS,
  APPROVAL_ESCALATE_HOURS,
  APPROVAL_REMINDER_WORKING_HOURS,
  APPROVAL_REMINDERS_PER_SWEEP,
} from "@ce/core/constants";
import { isAppError, toAppError } from "@ce/core/errors";
import { parseId, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_HOUR } from "@ce/core/time";
import { and, asc, draftReminders, eq, lte, type Row, type ScopedQuery } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { isWorkspaceActive } from "../../platform/provisioning/directory.ts";
import { DRAFTING_ERRORS } from "../drafting/index.ts";
import { sendWindowOf } from "../sequences/settings.ts";
import { ownershipOf } from "./access.ts";
import { draftEvent } from "./events.ts";
import { findDraft, type DraftRow } from "./store.ts";
import { addWorkingHours, WORKING_DAY, type WorkingDay } from "./working-hours.ts";

export const SYSTEM_ACTOR = "system";

type ReminderRow = Row<typeof draftReminders>;

/** When a draft waiting since `since` is reminded and escalated, by the workspace's working day. */
export function reminderTimes(since: number, day: WorkingDay = WORKING_DAY) {
  const remindAt = addWorkingHours(since, APPROVAL_REMINDER_WORKING_HOURS, day);
  const escalateAt = Math.max(since + APPROVAL_ESCALATE_HOURS * MS_PER_HOUR, remindAt);
  return { remindAt, escalateAt, dueAt: Math.min(remindAt, escalateAt) };
}

/** The statements that (re)start the draft's reminders from `since`. */
export async function waitingAgain(
  runtime: EventRuntime,
  logger: Logger,
  draft: Pick<DraftRow, "id" | "workspaceId">,
  since: number,
): Promise<ScopedQuery<unknown>[]> {
  const day = await sendWindowOf(runtime, logger, parseId(draft.workspaceId ?? "", "ws"));
  const instance = runtime.db.forInstance();
  return [
    instance.delete(draftReminders, eq(draftReminders.draftId, draft.id)),
    instance.insert(draftReminders, {
      draftId: draft.id,
      draftWorkspaceId: draft.workspaceId ?? "",
      waitingSince: since,
      ...reminderTimes(since, day),
    }),
  ];
}

/** The rows due at `now`, earliest first. */
async function dueReminders(runtime: EventRuntime, now: number): Promise<ReminderRow[]> {
  return await runtime.db.forInstance().select(draftReminders, {
    where: lte(draftReminders.dueAt, now),
    orderBy: [asc(draftReminders.dueAt)],
    limit: APPROVAL_REMINDERS_PER_SWEEP,
  });
}

async function waitingDraft(runtime: EventRuntime, row: ReminderRow): Promise<DraftRow | null> {
  const workspaceId = parseId(row.draftWorkspaceId, "ws");
  if (!(await isWorkspaceActive(runtime.db, workspaceId))) return null;
  try {
    const draft = await findDraft(runtime.db.forWorkspace(workspaceId), row.draftId);
    return draft.status === "needs_approval" ? draft : null;
  } catch (error) {
    // Any other failure is tried again: it says nothing of the draft (CR-220).
    if (isAppError(error) && error.code === DRAFTING_ERRORS.draftNotFound.code) return null;
    throw error;
  }
}

/**
 * Takes the row for this run by moving its due time an hour on; false when
 * another run took it first. A run that stops halfway is picked up then.
 */
async function claim(runtime: EventRuntime, row: ReminderRow, now: number): Promise<boolean> {
  const [rows] = await runtime.db.batch([
    runtime.db
      .forInstance()
      .update(
        draftReminders,
        { dueAt: now + MS_PER_HOUR },
        and(eq(draftReminders.draftId, row.draftId), eq(draftReminders.dueAt, row.dueAt)),
      ),
  ]);
  return rows.length > 0;
}

async function remindOne(
  runtime: EventRuntime,
  logger: Logger,
  row: ReminderRow,
  now: number,
): Promise<number> {
  const instance = runtime.db.forInstance();
  const forget = eq(draftReminders.draftId, row.draftId);
  if (!(await claim(runtime, row, now))) return 0;
  const draft = await waitingDraft(runtime, row);
  if (draft === null) {
    await runtime.db.batch([instance.delete(draftReminders, forget)]);
    return 0;
  }
  const workspaceId = draft.workspaceId as Id<"ws">;
  const owner = await ownershipOf(runtime.db.forWorkspace(workspaceId), draft.mailboxId);
  const scope = {
    runtime,
    workspaceId,
    actor: SYSTEM_ACTOR,
    correlationId: runtime.newId("cor"),
  };
  const payload = {
    version: draft.version,
    approverId: owner?.ownerId ?? null,
    waitingSince: row.waitingSince,
  };
  const remind = row.remindAt !== null && row.remindAt <= now;
  const escalate = row.escalateAt !== null && row.escalateAt <= now;
  const events = [
    ...(remind ? [draftEvent(scope, "draft.approval_reminded", draft, payload)] : []),
    ...(escalate ? [draftEvent(scope, "draft.approval_escalated", draft, payload)] : []),
  ];
  const remindAt = remind ? null : row.remindAt;
  const escalateAt = escalate ? null : row.escalateAt;
  const next = [remindAt, escalateAt].filter((at): at is number => at !== null);
  const uow = runtime.db.forWorkspace(workspaceId).unitOfWork();
  uow.add(
    next.length === 0
      ? instance.delete(draftReminders, forget)
      : instance.update(
          draftReminders,
          { remindAt, escalateAt, dueAt: Math.min(...next), failures: 0 },
          forget,
        ),
  );
  await commitAndDispatch(runtime, uow, events, logger);
  return events.length;
}

/** Counts the row's failure; drops it once RETRY_DELAYS_SECONDS failures ran out. */
async function failed(runtime: EventRuntime, logger: Logger, row: ReminderRow): Promise<void> {
  const instance = runtime.db.forInstance();
  const forget = eq(draftReminders.draftId, row.draftId);
  const failures = row.failures + 1;
  try {
    if (failures < RETRY_DELAYS_SECONDS.length)
      await runtime.db.batch([instance.update(draftReminders, { failures }, forget)]);
    else {
      await runtime.db.batch([instance.delete(draftReminders, forget)]);
      logger.error("approval reminder dropped after failing every run", { draftId: row.draftId });
    }
  } catch (error) {
    const { code } = toAppError(error);
    logger.error("approval reminder failure not counted", { draftId: row.draftId, code });
  }
}

/** The cron job: reminds and escalates the drafts due now; answers how many events it emitted. */
export async function remindApprovers(runtime: EventRuntime, logger: Logger): Promise<number> {
  const now = runtime.now();
  let emitted = 0;
  for (const row of await dueReminders(runtime, now)) {
    try {
      emitted += await remindOne(runtime, logger, row, now);
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.error("approval reminder failed", { draftId: row.draftId, code, kind });
      await failed(runtime, logger, row);
    }
  }
  if (emitted > 0) logger.info("approval.reminded", { events: emitted });
  return emitted;
}
