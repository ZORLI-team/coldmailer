/**
 * Follow-ups (CR-139): a job of the every-minute Cron Trigger takes the
 * `follow_ups` rows whose day has come, earliest first, at most
 * APPROVAL_REMINDERS_PER_SWEEP a run, and emits `follow_up.due` for each
 * (notifications tell the mailbox's owner), then forgets the row. A row
 * whose workspace is archived is forgotten without an event. A row that
 * fails is tried again at the next run. A row that waits for someone who
 * went quiet (CR-196) emits `conversation.quiet` instead, if they still are.
 */
import { APPROVAL_REMINDERS_PER_SWEEP, SEQUENCE_BLOCKED_RETRY_HOURS } from "@ce/core/constants";
import { createEvent, getEvent } from "@ce/core/events";
import { toAppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_HOUR } from "@ce/core/time";
import { and, asc, eq, followUps, lte, type Row } from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";
import { inboxReadLately } from "../../sequences/inbox-gate.ts";
import { stillQuiet } from "../../tasks/nudges/quiet.ts";

/** The hour of the day, UTC, a follow-up is due on its day. */
const FOLLOW_UP_HOUR_UTC = 9;
const SYSTEM_ACTOR = "system";

type FollowUpRow = Row<typeof followUps>;

/** When a follow-up on `day` (`YYYY-MM-DD`) is due: that morning. */
export function followUpAt(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) + FOLLOW_UP_HOUR_UTC * MS_PER_HOUR;
}

async function dueOne(runtime: EventRuntime, logger: Logger, row: FollowUpRow): Promise<boolean> {
  const instance = runtime.db.forInstance();
  // Taken by deleting it: a run that loses the race sees no row and does nothing.
  const forget = and(eq(followUps.threadId, row.threadId), eq(followUps.dueAt, row.dueAt));
  const workspaceId = parseId(row.threadWorkspaceId, "ws");
  if (!(await isWorkspaceActive(runtime.db, workspaceId))) {
    await runtime.db.batch([instance.delete(followUps, forget)]);
    return false;
  }
  if (row.kind === "quiet") {
    // An unread inbox may hold their answer: look again later (CR-191).
    if (!(await inboxReadLately(runtime.db, workspaceId, row.mailboxId, runtime.now()))) {
      const dueAt = runtime.now() + SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR;
      await runtime.db.batch([instance.update(followUps, { dueAt }, forget)]);
      return false;
    }
    if (!(await stillQuiet(runtime.db, workspaceId, row))) {
      await runtime.db.batch([instance.delete(followUps, forget)]);
      return false;
    }
  }
  const event = createEvent(
    getEvent(row.kind === "quiet" ? "conversation.quiet" : "follow_up.due"),
    {
      workspaceId,
      subject: `thread:${row.threadId}`,
      actor: SYSTEM_ACTOR,
      correlationId: runtime.newId("cor"),
      causationId: null,
      payload: {
        threadId: row.threadId,
        mailboxId: row.mailboxId,
        messageId: row.messageId,
        contactId: row.contactId,
        dueOn: row.dueOn,
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const uow = runtime.db.forWorkspace(workspaceId).unitOfWork();
  uow.add(instance.delete(followUps, forget));
  await commitAndDispatch(runtime, uow, [event], logger);
  return true;
}

/** The cron job: tells the owners of the follow-ups due now; answers how many it told. */
export async function dueFollowUps(runtime: EventRuntime, logger: Logger): Promise<number> {
  const rows = await runtime.db.forInstance().select(followUps, {
    where: lte(followUps.dueAt, runtime.now()),
    orderBy: [asc(followUps.dueAt)],
    limit: APPROVAL_REMINDERS_PER_SWEEP,
  });
  let told = 0;
  for (const row of rows) {
    try {
      if (await dueOne(runtime, logger, row)) told += 1;
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.error("follow-up not told", { threadId: row.threadId, code, kind });
    }
  }
  if (told > 0) logger.info("follow-ups due", { told });
  return told;
}
