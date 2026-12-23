/**
 * The counters of `result_counts` (F-043): each change adds one to some of
 * a group's numbers on one UTC day, for the campaign's bucket and for every
 * campaign (`*`), in the handler's own batch. A missing row is inserted at
 * zero first (`ON CONFLICT DO NOTHING`), then incremented, so two handlers
 * counting the same group on the same day never lose a count.
 */
import { and, eq, increment, resultCounts, type ScopedQuery, type ScopedRepository } from "@ce/db";
import { ALL_CAMPAIGNS, NO_CAMPAIGN, type ResultDimension } from "./keys.ts";

export const COUNT_FIELDS = Object.freeze([
  "sent",
  "contacted",
  "replied",
  "positive",
  "unsubscribed",
  "bounced",
  "meetings",
  "drafts",
  "unedited",
] as const);
export type CountField = (typeof COUNT_FIELDS)[number];
export type Deltas = Partial<Record<CountField, number>>;

/** One group a change counts toward. */
export interface Group {
  readonly dimension: ResultDimension;
  readonly key: string;
  readonly label?: string | null;
}

/** Where a change is counted: its day and campaign (null outside campaigns). */
export interface CountAt {
  readonly day: string;
  readonly campaignId: string | null;
  /** Count only in the every-campaign bucket (sending domains). */
  readonly allOnly?: boolean;
}

const ZERO = {
  sent: 0,
  contacted: 0,
  replied: 0,
  positive: 0,
  unsubscribed: 0,
  bounced: 0,
  meetings: 0,
  drafts: 0,
  unedited: 0,
};

/** The queries that add `deltas` to each group; none when every delta is zero. */
export function countQueries(
  workspace: ScopedRepository,
  at: CountAt,
  groups: readonly Group[],
  deltas: Deltas,
): ScopedQuery<unknown>[] {
  const changes = Object.fromEntries(
    COUNT_FIELDS.filter((field) => (deltas[field] ?? 0) !== 0).map((field) => [
      field,
      increment(resultCounts[field], deltas[field] ?? 0),
    ]),
  );
  if (Object.keys(changes).length === 0) return [];
  const buckets =
    at.allOnly === true ? [ALL_CAMPAIGNS] : [ALL_CAMPAIGNS, at.campaignId ?? NO_CAMPAIGN];
  return buckets.flatMap((campaign) =>
    groups.flatMap((group) => [
      workspace.insert(
        resultCounts,
        {
          campaign,
          day: at.day,
          dimension: group.dimension,
          key: group.key,
          label: group.label ?? null,
          ...ZERO,
        },
        { ignoreConflicts: true },
      ),
      workspace.update(
        resultCounts,
        changes,
        and(
          eq(resultCounts.campaign, campaign),
          eq(resultCounts.day, at.day),
          eq(resultCounts.dimension, group.dimension),
          eq(resultCounts.key, group.key),
        ),
      ),
    ]),
  );
}
