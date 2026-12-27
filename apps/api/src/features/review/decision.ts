import { REJECT_REASONS, type RejectReason } from "./events.ts";
import type { ReviewRow } from "./store.ts";

const isReason = (reason: string | null): reason is RejectReason =>
  reason !== null && (REJECT_REASONS as readonly string[]).includes(reason);

/** A decision as the API answers it. */
export function decisionOf(review: ReviewRow) {
  return {
    decision: review.decision,
    reason: isReason(review.reason) ? review.reason : null,
    edited: review.edited,
    automatic: review.automatic,
    sequenceId: review.sequenceId,
    enrollmentId: review.enrollmentId,
    reviewedBy: review.reviewedBy,
    reviewedAt: review.reviewedAt,
  };
}
