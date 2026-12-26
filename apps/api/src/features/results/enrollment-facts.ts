/**
 * What an enrolment's results are grouped by (F-043): its campaign (the
 * campaign running its sequence), the persona that campaign targets (or,
 * outside campaigns, the persona of the angle approved for it), and the
 * approved angle: its use case and who wrote it. Kept in
 * `result_enrollments`, written when `enrollment.started` is handled and
 * worked out again here whenever a later event finds it missing or
 * without its angle (the approval commits after the enrolment, CR-076).
 */
import { ANGLE_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import {
  and,
  angleReviews,
  angles,
  campaigns,
  enrollments,
  eq,
  resultEnrollments,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
  sequenceSteps,
} from "@ce/db";
import { angleKeyOf, modelKeyOf, subjectOf } from "./keys.ts";
import { campaignSubject, enrollmentCampaign } from "../sequences/index.ts";

export type EnrollmentFacts = Row<typeof resultEnrollments>;

interface AngleFacts {
  personaId: string;
  angleKey: string | null;
  angleLabel: string | null;
  angleModel: string | null;
  whyNow: string | null;
}

async function first<T>(query: PromiseLike<T[]>): Promise<T | null> {
  return (await query)[0] ?? null;
}

/** The angle approved for the enrolment, if any. */
export async function approvedAngle(
  workspace: ScopedRepository,
  enrollmentId: string,
): Promise<AngleFacts | null> {
  const review = await first(
    workspace.select(angleReviews, {
      where: and(
        eq(angleReviews.enrollmentId, enrollmentId),
        eq(angleReviews.decision, "approved"),
      ),
      limit: 1,
    }),
  );
  if (review === null) return null;
  const angle = await first(
    workspace.select(angles, {
      where: and(eq(angles.contactId, review.contactId), eq(angles.runId, review.runId)),
      limit: 1,
    }),
  );
  const useCase = angle?.useCase ?? null;
  return {
    personaId: review.personaId,
    angleKey: useCase === null ? null : angleKeyOf(useCase).slice(0, ANGLE_TEXT_MAX_CHARACTERS),
    angleLabel: useCase?.slice(0, ANGLE_TEXT_MAX_CHARACTERS) ?? null,
    angleModel:
      angle?.provider == null || angle.model == null
        ? null
        : modelKeyOf(angle.provider, angle.model),
    whyNow: angle?.whyNow ?? null,
  };
}

/**
 * The subject line of the enrolment's first email as results group it
 * (CR-163): the template that made it (the campaign's A/B line picked for
 * the enrolment, else the sequence's own), or the subject as sent.
 */
export async function firstSubject(
  workspace: ScopedRepository,
  enrollmentId: string,
  sent: string,
): Promise<ReturnType<typeof subjectOf>> {
  const enrollment = await first(
    workspace.select(enrollments, { where: eq(enrollments.id, enrollmentId), limit: 1 }),
  );
  if (enrollment === null) return subjectOf(null, sent);
  const [campaign, step] = await Promise.all([
    first(workspace.select(campaigns, enrollmentCampaign(enrollment))),
    first(
      workspace.select(sequenceSteps, {
        where: and(
          eq(sequenceSteps.sequenceId, enrollment.sequenceId),
          eq(sequenceSteps.version, enrollment.sequenceVersion),
          eq(sequenceSteps.position, 1),
        ),
        limit: 1,
      }),
    ),
  ]);
  return subjectOf(campaignSubject(campaign, enrollmentId) ?? step?.subject ?? null, sent);
}

/** The enrolment's facts worked out from the sequence engine's, campaigns' and review's rows. */
async function derive(
  workspace: ScopedRepository,
  enrollmentId: string,
): Promise<Omit<EnrollmentFacts, "workspaceId" | "createdAt" | "updatedAt"> | null> {
  const enrollment = await first(
    workspace.select(enrollments, { where: eq(enrollments.id, enrollmentId), limit: 1 }),
  );
  if (enrollment === null) return null;
  const [campaign, angle] = await Promise.all([
    first(workspace.select(campaigns, enrollmentCampaign(enrollment))),
    approvedAngle(workspace, enrollmentId),
  ]);
  return {
    enrollmentId,
    sequenceId: enrollment.sequenceId,
    campaignId: campaign?.id ?? null,
    personaId: campaign?.personaId ?? angle?.personaId ?? null,
    contactId: enrollment.contactId,
    companyId: enrollment.companyId,
    angleKey: angle?.angleKey ?? null,
    angleLabel: angle?.angleLabel ?? null,
    angleModel: angle?.angleModel ?? null,
    whyNow: angle?.whyNow ?? null,
    subjectKey: null,
    subjectLabel: null,
    threadId: null,
    replied: false,
    positive: false,
    unsubscribed: false,
    intent: null,
    labelMessageId: null,
    replyPosition: null,
    replyMailboxId: null,
    repliedAt: null,
    unsubscribedAt: null,
    unsubscribePosition: null,
    unsubscribeMailboxId: null,
    bounced: false,
    bouncePosition: null,
    bounceMailboxId: null,
    bouncedAt: null,
    meetingId: null,
    meetingAt: null,
    meetingPosition: null,
    meetingMailboxId: null,
    firstSentAt: null,
    enrolledAt: enrollment.createdAt,
  };
}

/**
 * The enrolment's facts, and the queries that store them (or its angle,
 * found since) in the caller's batch; null when the enrolment is unknown.
 */
export async function enrollmentFacts(
  workspace: ScopedRepository,
  enrollmentId: string,
): Promise<{ facts: EnrollmentFacts; queries: ScopedQuery<unknown>[] } | null> {
  const stored = await first(
    workspace.select(resultEnrollments, {
      where: eq(resultEnrollments.enrollmentId, enrollmentId),
      limit: 1,
    }),
  );
  if (stored !== null) {
    if (stored.angleKey !== null) return { facts: stored, queries: [] };
    const angle = await approvedAngle(workspace, enrollmentId);
    if (angle === null) return { facts: stored, queries: [] };
    const changes = {
      personaId: stored.personaId ?? angle.personaId,
      angleKey: angle.angleKey,
      angleLabel: angle.angleLabel,
      angleModel: angle.angleModel,
      whyNow: angle.whyNow,
    };
    return {
      facts: { ...stored, ...changes },
      queries: [
        workspace.update(
          resultEnrollments,
          changes,
          eq(resultEnrollments.enrollmentId, enrollmentId),
        ),
      ],
    };
  }
  const derived = await derive(workspace, enrollmentId);
  if (derived === null) return null;
  const now = derived.enrolledAt;
  return {
    facts: { ...derived, workspaceId: workspace.workspaceId, createdAt: now, updatedAt: now },
    queries: [workspace.insert(resultEnrollments, derived, { ignoreConflicts: true })],
  };
}
