/**
 * Which enrolments a campaign made. A sequence may serve another campaign
 * once the first is archived (CR-123, FLOW-8), so a campaign's enrolments are
 * those of its sequence made while it was in use. `enrollmentCampaign`
 * (`campaign.ts`) reads the same rule from the enrolment's side.
 */
import { and, eq, enrollments, gte, lte, type SQL } from "@ce/db";
import type { CampaignRow } from "./campaign.ts";

type Window = Pick<CampaignRow, "sequenceId" | "createdAt" | "archivedAt">;

/** The enrolments the campaign made, and none of another campaign's of the same sequence. */
export function madeByCampaign({ sequenceId, createdAt, archivedAt }: Window): SQL | undefined {
  return and(
    eq(enrollments.sequenceId, sequenceId),
    gte(enrollments.createdAt, createdAt),
    archivedAt === null ? undefined : lte(enrollments.createdAt, archivedAt),
  );
}

/** The one of these campaigns that made the enrolment, or null outside a campaign. */
export function campaignThatMade<Campaign extends Window>(
  campaigns: readonly Campaign[],
  enrollment: { readonly sequenceId: string; readonly createdAt: number },
): Campaign | null {
  const inUse = campaigns.filter(
    ({ sequenceId, createdAt, archivedAt }) =>
      sequenceId === enrollment.sequenceId &&
      createdAt <= enrollment.createdAt &&
      (archivedAt === null || archivedAt >= enrollment.createdAt),
  );
  return inUse.reduce<Campaign | null>(
    (newest, each) => (newest === null || each.createdAt > newest.createdAt ? each : newest),
    null,
  );
}
