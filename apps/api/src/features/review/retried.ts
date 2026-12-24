/**
 * What an approval does when the contact is in a running sequence already.
 * A retry after the decision failed to save, or a second click, answers
 * that enrolment, so the decision is recorded once and nobody is enrolled
 * twice (CR-123, DATA-1). An enrolment made from another run's first email
 * is refused as `review.already_emailing`: this email would never be sent,
 * so the approval must not look like it worked (CR-177).
 */
import { AppError, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { angleReviews, eq } from "@ce/db";
import { SEQUENCE_ERRORS, type EnrolContext } from "../sequences/index.ts";
import { findEnrollment, type EnrollmentRow } from "../sequences/store.ts";
import { REVIEW_ERRORS } from "./errors.ts";

/** The first email being approved: whose it is, the run that wrote it and its final texts. */
export interface ApprovedEmail {
  readonly contactId: string;
  readonly runId: string;
  readonly slots: Readonly<Record<string, string>>;
}

type Texts = Readonly<Record<string, string | null>>;

function sameTexts(a: Texts, b: Texts) {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
}

/** Whether the running enrolment sends this email: its decision names the run or, without one, its texts match. */
async function sendsThisEmail(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  running: EnrollmentRow,
  email: ApprovedEmail,
): Promise<boolean> {
  const [decision] = await enrolling.runtime.db.forWorkspace(workspaceId).select(angleReviews, {
    where: eq(angleReviews.enrollmentId, running.id),
    limit: 1,
  });
  return decision === undefined
    ? sameTexts(running.values.ai, email.slots)
    : decision.runId === email.runId;
}

/** Enrols (`fresh`), or answers the running enrolment that sends this same email. */
export async function enrolledOrRetried(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  email: ApprovedEmail,
  start: () => Promise<EnrollmentRow>,
): Promise<{ readonly enrollment: EnrollmentRow; readonly fresh: boolean }> {
  try {
    return { enrollment: await start(), fresh: true };
  } catch (error) {
    if (!isAppError(error) || error.code !== SEQUENCE_ERRORS.alreadyEnrolled.code) throw error;
    const id = String(error.details["enrollmentId"] ?? "") as Id<"enr">;
    const running = await findEnrollment(enrolling.runtime.db, workspaceId, id);
    if (running?.contactId !== email.contactId) throw error;
    if (!(await sendsThisEmail(enrolling, workspaceId, running, email)))
      throw new AppError(REVIEW_ERRORS.alreadyEmailing, { details: { enrollmentId: running.id } });
    return { enrollment: running, fresh: false };
  }
}
