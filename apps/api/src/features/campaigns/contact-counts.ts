/**
 * How many of a campaign's contacts are where, all of them (CR-204), and the
 * sends among them that are stuck, so neither depends on which page of
 * contacts is open.
 */
import { CAMPAIGNS_PAGE_SIZE, SEND_STUCK_MINUTES } from "@ce/core/constants";
import {
  and,
  asc,
  countAll,
  enrollments,
  eq,
  inArray,
  nextEmailStuckSince,
  type Database,
  type EnrollmentStatus,
} from "@ce/db";
import type { Id } from "@ce/core/ids";
import type { CampaignRow } from "../sequences/campaign.ts";
import { madeByCampaign } from "../sequences/campaign-window.ts";
import { MS_PER_MINUTE } from "@ce/core/time";

export interface ContactCounts {
  readonly items: { status: EnrollmentStatus; stepsSent: number; count: number }[];
  /** Of the stopped ones, those who answered or booked a meeting. */
  readonly replied: number;
  /** The idempotency keys of its stuck sends. */
  readonly stuck: string[];
}

/** Stops that are an answer, as a person's place counts them (`@ce/db` places). */
const ANSWERED = ["replied", "company_replied", "meeting_booked"] as const;

export async function contactCounts(
  db: Database,
  workspaceId: Id<"ws">,
  campaign: CampaignRow,
  now: number,
): Promise<ContactCounts> {
  const workspace = db.forWorkspace(workspaceId);
  const own = madeByCampaign(campaign);
  const [items, stuck, [replied]] = await Promise.all([
    workspace.aggregate(
      enrollments,
      { status: enrollments.status, stepsSent: enrollments.stepsSent, count: countAll },
      {
        where: own,
        groupBy: [enrollments.status, enrollments.stepsSent],
        orderBy: [asc(enrollments.stepsSent)],
      },
    ),
    workspace.select(enrollments, {
      where: and(own, nextEmailStuckSince(now - SEND_STUCK_MINUTES * MS_PER_MINUTE)),
      limit: CAMPAIGNS_PAGE_SIZE,
    }),
    workspace.aggregate(
      enrollments,
      { count: countAll },
      {
        where: and(
          own,
          eq(enrollments.status, "stopped"),
          inArray(enrollments.stopReason, [...ANSWERED]),
        ),
        groupBy: [enrollments.status],
      },
    ),
  ]);
  return {
    items,
    replied: replied?.count ?? 0,
    stuck: stuck.map((row) => `${row.id}:${String(row.stepsSent + 1)}`),
  };
}
