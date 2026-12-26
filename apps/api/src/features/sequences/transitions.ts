/**
 * Every change of an enrolment's state, each committed with its event in one
 * batch (CL-ARCH-06): stop, pause, resume, complete, move. A change applies
 * only to an enrolment still running or waiting, so a stopped or completed
 * one never changes again. What a send leaves is in `sent.ts`.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventInput } from "@ce/core/events";
import {
  and,
  enrollments,
  eq,
  inArray,
  type RowChanges,
  type ScopedQuery,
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

/** Rows and events that commit in the change's own batch, or not at all. */
interface Alongside {
  readonly queries?: readonly ScopedQuery<unknown>[];
  readonly events?: readonly EventInput[];
}

export const isLive = (row: EnrollmentRow) =>
  (LIVE_STATUSES as readonly string[]).includes(row.status);

/** The enrolment, only while it runs or waits. */
export function live(row: EnrollmentRow): SQL | undefined {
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
  alongside: Alongside = {},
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
  for (const query of alongside.queries ?? []) uow.add(query);
  await commitAndDispatch(runtime, uow, [event(next), ...(alongside.events ?? [])], logger);
  return next;
}

/** Stops a running or waiting enrolment; answers the stopped row, or null when it had ended. */
export async function stopEnrollment(
  context: ChangeContext,
  row: EnrollmentRow,
  reason: StopReason,
  messageId: Id<"msg"> | null = null,
  alongside: Alongside = {},
): Promise<EnrollmentRow | null> {
  if (!isLive(row)) return null;
  const changes = {
    status: "stopped" as const,
    stopReason: reason,
    pauseReason: null,
    resumeAt: null,
    endedAt: context.runtime.now(),
  };
  const stopped = await commit(
    context,
    row,
    changes,
    (next) => enrollmentStopped(context.runtime, next, context.cause, reason, messageId),
    alongside,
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

/**
 * Holds the next step for triage of a reply, keeping the return date of an
 * out-of-office pause it interrupts, so that a colleague's reply does not
 * end it (CR-220).
 */
export async function holdForReply(
  context: ChangeContext,
  row: EnrollmentRow,
): Promise<EnrollmentRow | null> {
  const away = row.pauseReason === "out_of_office" || row.pauseReason === "reply";
  return await pauseEnrollment(context, row, "reply", { resumeAt: away ? row.resumeAt : null });
}

/**
 * Accounts for replies stored up to `repliesSeenAt` on an enrolment that is
 * not held: one triaged before its arrival was handled holds nobody
 * afterwards (CR-220). No event: nothing changes for anyone.
 */
export async function accountForReplies(
  context: ChangeContext,
  row: EnrollmentRow,
  repliesSeenAt: number,
): Promise<void> {
  if (row.repliesSeenAt >= repliesSeenAt) return;
  const { db } = context.runtime;
  await db.batch([
    db.forWorkspace(workspaceOf(row)).update(enrollments, { repliesSeenAt }, live(row)),
  ]);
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
