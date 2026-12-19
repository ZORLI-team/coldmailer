/**
 * Every change of an enrolment's state, each committed with its event in one
 * batch (CL-ARCH-06): stop, pause, resume, and a step sent (which completes
 * the enrolment after its last step). A change applies only to an enrolment
 * still running or waiting, so a stopped or completed one never changes again.
 */
import { SEQUENCES_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventInput } from "@ce/core/events";
import {
  and,
  asc,
  enrollments,
  eq,
  gt,
  inArray,
  type RowChanges,
  type SelectOptions,
} from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  enrollmentCompleted,
  enrollmentMoved,
  enrollmentPaused,
  enrollmentResumed,
  enrollmentStopped,
  type Cause,
  type PauseReason,
  type StopReason,
} from "./events.ts";
import { LIVE_STATUSES, workspaceOf, type EnrollmentRow } from "./store.ts";

type SQL = NonNullable<SelectOptions["where"]>;

export interface ChangeContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly cause: Cause;
}

const isLive = (row: EnrollmentRow) => (LIVE_STATUSES as readonly string[]).includes(row.status);

function live(row: EnrollmentRow): SQL | undefined {
  return and(eq(enrollments.id, row.id), inArray(enrollments.status, LIVE_STATUSES));
}

/**
 * Commits a change with its event. The row is read again first: one that
 * ended since the caller read it (a stop racing a send, two handlers at
 * once) changes nothing and emits no event, answering null (CR-139). The
 * update keeps its own live-status guard for the moment between.
 */
async function commit(
  context: ChangeContext,
  row: EnrollmentRow,
  changes: RowChanges<typeof enrollments>,
  event: (next: EnrollmentRow) => EventInput,
): Promise<EnrollmentRow | null> {
  const { runtime, logger } = context;
  const workspace = runtime.db.forWorkspace(workspaceOf(row));
  const [fresh] = await workspace.select(enrollments, {
    where: eq(enrollments.id, row.id),
    limit: 1,
  });
  if (fresh === undefined || !isLive(fresh)) return null;
  const next = { ...fresh, ...changes } as EnrollmentRow;
  const uow = workspace.unitOfWork().add(workspace.update(enrollments, changes, live(row)));
  await commitAndDispatch(runtime, uow, [event(next)], logger);
  return next;
}

/** Stops a running or waiting enrolment; answers the stopped row, or null when it had ended. */
export async function stopEnrollment(
  context: ChangeContext,
  row: EnrollmentRow,
  reason: StopReason,
  messageId: Id<"msg"> | null = null,
): Promise<EnrollmentRow | null> {
  if (!isLive(row)) return null;
  const changes = {
    status: "stopped" as const,
    stopReason: reason,
    pauseReason: null,
    resumeAt: null,
    endedAt: context.runtime.now(),
  };
  const stopped = await commit(context, row, changes, (next) =>
    enrollmentStopped(context.runtime, next, context.cause, reason, messageId),
  );
  if (stopped !== null) context.logger.info("enrollment stopped", { enrollmentId: row.id, reason });
  return stopped;
}

/** Holds the next step: for triage (`reply`), until `resumeAt`, or for another mailbox. */
export async function pauseEnrollment(
  context: ChangeContext,
  row: EnrollmentRow,
  reason: PauseReason,
  options: { resumeAt?: number | null; repliesSeenAt?: number } = {},
): Promise<EnrollmentRow | null> {
  if (!isLive(row)) return null;
  const resumeAt = options.resumeAt ?? null;
  if (row.status === "paused" && row.pauseReason === reason && row.resumeAt === resumeAt)
    return null;
  const changes = {
    status: "paused" as const,
    pauseReason: reason,
    resumeAt,
    repliesSeenAt: Math.max(row.repliesSeenAt, options.repliesSeenAt ?? row.repliesSeenAt),
  };
  const paused = await commit(context, row, changes, (next) =>
    enrollmentPaused(context.runtime, next, context.cause, reason, resumeAt),
  );
  if (paused !== null) context.logger.info("enrollment paused", { enrollmentId: row.id, reason });
  return paused;
}

/** Lets a paused enrolment go on; replies stored up to `repliesSeenAt` no longer hold it. */
export async function resumeEnrollment(
  context: ChangeContext,
  row: EnrollmentRow,
  repliesSeenAt: number = row.repliesSeenAt,
): Promise<EnrollmentRow | null> {
  if (row.status !== "paused") return null;
  const changes = {
    status: "active" as const,
    pauseReason: null,
    resumeAt: null,
    repliesSeenAt: Math.max(row.repliesSeenAt, repliesSeenAt),
  };
  const resumed = await commit(context, row, changes, (next) =>
    enrollmentResumed(context.runtime, next, context.cause),
  );
  if (resumed !== null) context.logger.info("enrollment resumed", { enrollmentId: row.id });
  return resumed;
}

/** Completes an enrolment with no step left to send. */
export async function completeEnrollment(
  context: ChangeContext,
  row: EnrollmentRow,
): Promise<EnrollmentRow | null> {
  if (!isLive(row)) return null;
  const changes = {
    status: "completed" as const,
    pauseReason: null,
    resumeAt: null,
    endedAt: context.runtime.now(),
  };
  return await commit(context, row, changes, (next) =>
    enrollmentCompleted(context.runtime, next, context.cause),
  );
}

export interface SentStep {
  readonly messageId: Id<"msg">;
  readonly rfcMessageId: string;
  readonly sentAt: number;
  readonly providerThreadId: string | null;
  /** The first email's subject as sent, kept for the follow-ups. */
  readonly subject: string | null;
  /** True when it was the sequence's last step. */
  readonly last: boolean;
}

/** Records a sent step; after the last one the enrolment is completed (`enrollment.completed`). */
export async function recordSent(
  context: ChangeContext,
  row: EnrollmentRow,
  sent: SentStep,
): Promise<EnrollmentRow> {
  const { runtime, logger } = context;
  const first = row.stepsSent === 0;
  const changes = {
    stepsSent: row.stepsSent + 1,
    lastSentAt: sent.sentAt,
    sendAttempts: 0,
    rfcMessageIds: [...row.rfcMessageIds, sent.rfcMessageId],
    providerThreadId: row.providerThreadId ?? sent.providerThreadId,
    ...(first ? { firstMessageId: sent.messageId, threadSubject: sent.subject } : {}),
    ...(sent.last ? { status: "completed" as const, endedAt: runtime.now() } : {}),
  };
  const workspace = runtime.db.forWorkspace(workspaceOf(row));
  const next = { ...row, ...changes } as EnrollmentRow;
  const uow = workspace.unitOfWork().add(workspace.update(enrollments, changes, live(row)));
  await commitAndDispatch(
    runtime,
    uow,
    sent.last ? [enrollmentCompleted(runtime, next, context.cause)] : [],
    logger,
  );
  logger.info("sequence step sent", {
    enrollmentId: row.id,
    step: next.stepsSent,
    messageId: sent.messageId,
  });
  return next;
}

/**
 * Moves the next try of an enrolment already held (`sending_blocked`) to
 * `resumeAt`, without an event: trying again and being turned back again is
 * not a new pause, so a long block does not announce a pause and a resume
 * every few hours (CR-139).
 */
export async function extendHold(
  context: ChangeContext,
  row: EnrollmentRow,
  resumeAt: number,
): Promise<void> {
  const { db } = context.runtime;
  await db.batch([
    db
      .forWorkspace(workspaceOf(row))
      .update(
        enrollments,
        { resumeAt },
        and(
          live(row),
          eq(enrollments.status, "paused"),
          eq(enrollments.pauseReason, "sending_blocked"),
        ),
      ),
  ]);
}

/** Counts a turned-back try of the current step (no event: nothing others react to). */
export async function countAttempt(context: ChangeContext, row: EnrollmentRow): Promise<number> {
  const attempts = row.sendAttempts + 1;
  const { db } = context.runtime;
  await db.batch([
    db.forWorkspace(workspaceOf(row)).update(enrollments, { sendAttempts: attempts }, live(row)),
  ]);
  return attempts;
}

/**
 * Runs `change` on every running or waiting enrolment of the workspace that
 * matches `where`, a page of SEQUENCES_PAGE_SIZE at a time; answers the ids
 * it changed. Each change commits on its own, so a retry redoes only the rest.
 */
export async function changeEach(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  where: SQL | undefined,
  change: (row: EnrollmentRow) => Promise<EnrollmentRow | null>,
): Promise<Id<"enr">[]> {
  const changed: Id<"enr">[] = [];
  let after: string | null = null;
  for (;;) {
    const page: EnrollmentRow[] = await runtime.db.forWorkspace(workspaceId).select(enrollments, {
      where: and(
        where,
        inArray(enrollments.status, LIVE_STATUSES),
        after === null ? undefined : gt(enrollments.id, after),
      ),
      orderBy: [asc(enrollments.id)],
      limit: SEQUENCES_PAGE_SIZE,
    });
    for (const row of page) if ((await change(row)) !== null) changed.push(row.id as Id<"enr">);
    const last = page.at(-1);
    if (last === undefined || page.length < SEQUENCES_PAGE_SIZE) return changed;
    after = last.id;
  }
}

/**
 * Moves a running or waiting enrolment to another mailbox of its campaign's
 * pool (AC-F018-4): its next step sends from `mailboxId` (a new provider
 * thread there, with the same In-Reply-To and References); a pause for the
 * removed mailbox ends. Emits `enrollment.moved`.
 */
export async function moveEnrollment(
  context: ChangeContext,
  row: EnrollmentRow,
  move: { readonly campaignId: string; readonly mailboxId: Id<"mbx"> },
): Promise<EnrollmentRow | null> {
  if (!isLive(row) || row.mailboxId === move.mailboxId) return null;
  const unpaused = row.status === "paused" && row.pauseReason === "mailbox_removed";
  const changes = {
    mailboxId: move.mailboxId,
    providerThreadId: null,
    ...(unpaused ? { status: "active" as const, pauseReason: null, resumeAt: null } : {}),
  };
  const moved = await commit(context, row, changes, (next) =>
    enrollmentMoved(context.runtime, next, context.cause, {
      campaignId: move.campaignId,
      fromMailboxId: row.mailboxId,
    }),
  );
  if (moved !== null)
    context.logger.info("enrollment moved", { enrollmentId: row.id, mailboxId: move.mailboxId });
  return moved;
}
