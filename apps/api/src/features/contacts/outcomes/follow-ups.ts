/**
 * Follow-ups (CR-139): a job of the every-minute Cron Trigger takes the
 * `follow_ups` rows whose day has come, earliest first, at most
 * APPROVAL_REMINDERS_PER_SWEEP a run, and emits `follow_up.due` for each
 * (notifications tell the mailbox's owner), then forgets the row. A row
 * whose workspace is archived is forgotten without an event. A row that
 * fails is tried again at the next run.
 */
import { APPROVAL_REMINDERS_PER_SWEEP } from "@ce/core/constants";
import { createEvent, getEvent } from "@ce/core/events";
import { toAppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { and, asc, eq, followUps, lte, type Row } from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";

/** The hour of the day, UTC, a follow-up is due on its day. */
const FOLLOW_UP_HOUR_UTC = 9;
const SYSTEM_ACTOR = "system";

type FollowUpRow = Row<typeof followUps>;

/** When a follow-up on `day` (`YYYY-MM-DD`) is due: that morning. */
export function followUpAt(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) + FOLLOW_UP_HOUR_UTC * 3_600_000;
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
  const event = createEvent(
    getEvent("follow_up.due"),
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
