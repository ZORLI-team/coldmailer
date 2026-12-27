/**
 * Rejecting an angle (AC-F041-1): the person picks a reason from a fixed
 * list (not a fit, wrong person, already a customer); the decision and
 * `angle.rejected` commit together. The proposals handler reads the
 * reasons back to suggest persona changes (AC-F041-2). The person who
 * rejected may undo it within REVIEW_UNDO_SECONDS (CR-123, UI-11): the
 * decision is removed with `angle.rejection_undone`, so the contact is back
 * in the queue, the group it stopped goes on (CR-222) and the proposals are
 * worked out again without its reason.
 */
import { REVIEW_UNDO_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { EventRuntime } from "../../events/runtime.ts";
import { commitAndDispatch } from "../../events/publish.ts";
import type { Logger } from "@ce/core/logger";
import type { PersonaViewer } from "../personas/visible.ts";
import { decidableAngle } from "./approve.ts";
import { decisionOf } from "./decision.ts";
import { REVIEW_ERRORS } from "./errors.ts";
import {
  angleRejected,
  angleRejectionUndone,
  REJECT_REASONS,
  type RejectReason,
} from "./events.ts";
import { reopenGroupsQueries, stopGroupsQuery } from "./groups/store.ts";
import { deleteReviewQuery, insertReviewQuery, reviewOf } from "./store.ts";

export interface DecisionContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly correlationId: string;
}

export async function rejectAngle(
  context: DecisionContext,
  member: PersonaViewer,
  input: { readonly contactId: string; readonly runId: string; readonly reason: RejectReason },
) {
  const { runtime, logger } = context;
  const angle = await decidableAngle(context, member, input.contactId, input.runId);
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const now = runtime.now();
  const fields = {
    contactId: angle.contactId,
    runId: angle.runId,
    companyId: angle.companyId,
    personaId: angle.personaId,
    personaVersion: angle.personaVersion,
    decision: "rejected" as const,
    reason: input.reason,
    edited: false,
    slots: null,
    sequenceId: null,
    mailboxId: null,
    enrollmentId: null,
    groupId: null,
    automatic: false,
    reviewedBy: member.userId,
    reviewedAt: now,
  };
  const events = { ...runtime, actor: member.userId, correlationId: context.correlationId };
  await commitAndDispatch(
    runtime,
    workspace
      .unitOfWork()
      .add(insertReviewQuery(workspace, fields))
      .add(stopGroupsQuery(workspace, angle, now)),
    [angleRejected(events, member.workspaceId, angle, input.reason)],
    logger,
  );
  logger.info("angle rejected", { contactId: angle.contactId, reason: input.reason });
  return decisionOf({ ...fields, workspaceId: member.workspaceId, createdAt: now, updatedAt: now });
}

/** Undoes the member's own rejection of this contact's angle, while it is recent enough. */
export async function undoRejection(
  context: DecisionContext,
  member: PersonaViewer,
  input: { readonly contactId: string; readonly runId: string },
): Promise<{ contactId: string; runId: string }> {
  const { runtime, logger } = context;
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const review = await reviewOf(workspace, input.contactId, input.runId);
  const reason = REJECT_REASONS.find((each) => each === review?.reason);
  if (review?.decision !== "rejected" || reason === undefined)
    throw new AppError(REVIEW_ERRORS.notFound);
  const late = runtime.now() - review.reviewedAt > REVIEW_UNDO_SECONDS * 1000;
  if (late || review.reviewedBy !== member.userId) throw new AppError(REVIEW_ERRORS.undoExpired);
  const events = { ...runtime, actor: member.userId, correlationId: context.correlationId };
  const uow = workspace
    .unitOfWork()
    .add(deleteReviewQuery(workspace, review.contactId, review.runId));
  for (const query of await reopenGroupsQueries(workspace, review)) uow.add(query);
  await commitAndDispatch(
    runtime,
    uow,
    [angleRejectionUndone(events, member.workspaceId, review, reason)],
    logger,
  );
  logger.info("angle rejection undone", { contactId: review.contactId });
  return { contactId: review.contactId, runId: review.runId };
}
