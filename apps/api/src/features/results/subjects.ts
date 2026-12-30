/**
 * Results by the first email's subject line (CR-163): the
 * RESULTS_SUBJECTS_MAX lines most people were contacted with, most first.
 * Read apart from the other groups, because AI-written lines can be one per
 * contact and would crowd them out of RESULTS_COUNT_ROWS_MAX.
 */
import { RESULTS_SUBJECTS_MAX } from "@ce/core/constants";
import { and, asc, desc, eq, gte, minOf, resultCounts, sumOf, type ScopedRepository } from "@ce/db";
import type { RateGroup } from "./answer.ts";

/** `campaign` as counted (`*` for every one), from the UTC day `from` on. */
export async function topSubjects(
  workspace: ScopedRepository,
  campaign: string,
  from: string,
): Promise<RateGroup[]> {
  const contacted = sumOf(resultCounts.contacted);
  const rows = await workspace.aggregate(
    resultCounts,
    {
      key: resultCounts.key,
      label: minOf(resultCounts.label),
      sent: sumOf(resultCounts.sent),
      contacted,
      replied: sumOf(resultCounts.replied),
      positive: sumOf(resultCounts.positive),
      unsubscribed: sumOf(resultCounts.unsubscribed),
      bounced: sumOf(resultCounts.bounced),
      meetings: sumOf(resultCounts.meetings),
    },
    {
      where: and(
        eq(resultCounts.campaign, campaign),
        eq(resultCounts.dimension, "subject"),
        gte(resultCounts.day, from),
      ),
      groupBy: [resultCounts.key],
      orderBy: [desc(contacted), asc(resultCounts.key)],
      limit: RESULTS_SUBJECTS_MAX,
    },
  );
  return rows.map((row) => ({ ...row, label: row.label ?? row.key }));
}
