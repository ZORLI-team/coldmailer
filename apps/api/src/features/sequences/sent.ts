/**
 * What a try to send a step leaves on its enrolment: the step sent (which
 * completes the enrolment after its last one), a try turned back, or the
 * hold kept for the next try.
 */
import type { Id } from "@ce/core/ids";
import { and, enrollments, eq } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { enrollmentCompleted } from "./events.ts";
import { workspaceOf, type EnrollmentRow } from "./store.ts";
import { isLive, live, type ChangeContext } from "./transitions.ts";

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

/**
 * Records a sent step; after the last one the enrolment is completed
 * (`enrollment.completed`). One stopped while the email left keeps its stop
 * and its reason, with the step counted (CR-220).
 */
export async function recordSent(
  context: ChangeContext,
  row: EnrollmentRow,
  sent: SentStep,
): Promise<EnrollmentRow> {
  const { runtime, logger } = context;
  const workspace = runtime.db.forWorkspace(workspaceOf(row));
  const [fresh] = await workspace.select(enrollments, {
    where: eq(enrollments.id, row.id),
    limit: 1,
  });
  const running = fresh !== undefined && isLive(fresh);
  const completes = sent.last && running;
  const first = row.stepsSent === 0;
  const changes = {
    stepsSent: row.stepsSent + 1,
    lastSentAt: sent.sentAt,
    sendAttempts: 0,
    rfcMessageIds: [...row.rfcMessageIds, sent.rfcMessageId],
    providerThreadId: row.providerThreadId ?? sent.providerThreadId,
    ...(first ? { firstMessageId: sent.messageId, threadSubject: sent.subject } : {}),
    ...(completes ? { status: "completed" as const, endedAt: runtime.now() } : {}),
  };
  const next = { ...(running ? row : (fresh ?? row)), ...changes } as EnrollmentRow;
  const uow = workspace
    .unitOfWork()
    .add(
      workspace.update(enrollments, changes, completes ? live(row) : eq(enrollments.id, row.id)),
    );
  await commitAndDispatch(
    runtime,
    uow,
    completes ? [enrollmentCompleted(runtime, next, context.cause)] : [],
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
