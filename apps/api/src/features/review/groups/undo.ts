/**
 * Taking approvals back before their emails are sent (CR-185). An email
 * counts as sent from the moment its message exists, whether or not the
 * enrolment has recorded it, so nobody can be written to twice.
 */
import type { Id } from "@ce/core/ids";
import {
  and,
  angleReviews,
  enrollments,
  eq,
  gte,
  inArray,
  inJsonList,
  messages,
  not,
  type ScopedRepository,
} from "@ce/db";
import type { AngleRow } from "../../angles/index.ts";
import { LIVE_STATUSES, type EnrollmentRow } from "../../sequences/store.ts";
import { stopEnrollment, type ChangeContext } from "../../sequences/transitions.ts";
import { angleApprovalUndone } from "../events.ts";
import { deleteReviewQuery, type ReviewRow } from "../store.ts";

/** The key a sequence's first email is sent with (`sequences/outbound.ts`). */
const firstEmailKey = (enrollmentId: string) => `${enrollmentId}:1`;

async function withMessage(
  workspace: ScopedRepository,
  enrollmentIds: readonly string[],
): Promise<Set<string>> {
  if (enrollmentIds.length === 0) return new Set();
  const rows = await workspace.select(messages, {
    where: inJsonList(messages.idempotencyKey, enrollmentIds.map(firstEmailKey)),
  });
  const keys = new Set(rows.map(({ idempotencyKey }) => idempotencyKey));
  return new Set(enrollmentIds.filter((id) => keys.has(firstEmailKey(id))));
}

/** Among these decisions, the approvals whose email has not gone out, with their running enrolment. */
export async function unsent(
  workspace: ScopedRepository,
  reviews: readonly ReviewRow[],
): Promise<{ readonly review: ReviewRow; readonly enrollment: EnrollmentRow }[]> {
  const ids = reviews.flatMap(({ enrollmentId }) => (enrollmentId === null ? [] : [enrollmentId]));
  if (ids.length === 0) return [];
  const [running, gone] = await Promise.all([
    workspace.select(enrollments, {
      where: and(
        inJsonList(enrollments.id, ids),
        inArray(enrollments.status, LIVE_STATUSES),
        eq(enrollments.stepsSent, 0),
      ),
    }),
    withMessage(workspace, ids),
  ]);
  const byId = new Map(running.map((row) => [row.id, row]));
  return reviews.flatMap((review) => {
    const enrollment = byId.get(review.enrollmentId ?? "");
    return enrollment === undefined || gone.has(enrollment.id) ? [] : [{ review, enrollment }];
  });
}

/** Stops the enrolment and removes the decision in one batch; null when it had ended meanwhile. */
export async function takeBack(
  change: ChangeContext,
  workspace: ScopedRepository,
  { review, enrollment }: { readonly review: ReviewRow; readonly enrollment: EnrollmentRow },
): Promise<EnrollmentRow | null> {
  const { runtime, cause } = change;
  const events = { ...runtime, actor: cause.actor ?? "system", correlationId: cause.correlationId };
  return await stopEnrollment(change, enrollment, "stopped_by_person", null, {
    queries: [deleteReviewQuery(workspace, review.contactId, review.runId)],
    events: [
      angleApprovalUndone(events, enrollment.workspaceId as Id<"ws">, review, enrollment.id),
    ],
  });
}

/** Whether these very words went out before: an approval was taken back as its email was being sent. */
export async function wasSent(workspace: ScopedRepository, angle: AngleRow): Promise<boolean> {
  const rows = await workspace.select(enrollments, {
    where: and(
      eq(enrollments.contactId, angle.contactId),
      eq(enrollments.status, "stopped"),
      gte(enrollments.createdAt, angle.writtenAt),
      // One a decision still names was for another email of theirs (CR-222).
      not(workspace.exists(angleReviews, eq(angleReviews.enrollmentId, enrollments.id))),
    ),
  });
  return (
    (
      await withMessage(
        workspace,
        rows.map(({ id }) => id),
      )
    ).size > 0
  );
}
