/**
 * How first emails did by why they were written (CR-189), for the agents
 * that write the next ones. A reason with few people behind it is left out:
 * two replies of five prove nothing, and an agent would believe them.
 */
import { RESULTS_REASON_DAYS, RESULTS_REASON_PEOPLE_MIN } from "@ce/core/constants";
import { FIRST_EMAIL_REASONS } from "@ce/core/tasks";
import { and, eq, gte, resultCounts, sumOf, type ScopedRepository } from "@ce/db";
import { ALL_CAMPAIGNS } from "./keys.ts";
import { periodStart } from "./days.ts";
import { whyNowLabel } from "./view.ts";

const share = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)}%`;

/** One line for each reason with enough people behind it, the most good replies first. */
export async function reasonLines(repository: ScopedRepository, now: number): Promise<string[]> {
  const rows = await repository.aggregate(
    resultCounts,
    {
      key: resultCounts.key,
      contacted: sumOf(resultCounts.contacted),
      replied: sumOf(resultCounts.replied),
      positive: sumOf(resultCounts.positive),
    },
    {
      where: and(
        eq(resultCounts.campaign, ALL_CAMPAIGNS),
        gte(resultCounts.day, periodStart(now, RESULTS_REASON_DAYS)),
        eq(resultCounts.dimension, "why_now"),
      ),
      groupBy: [resultCounts.key],
      limit: Object.keys(FIRST_EMAIL_REASONS).length,
    },
  );
  return rows
    .filter(({ contacted }) => contacted >= RESULTS_REASON_PEOPLE_MIN)
    .toSorted((one, other) => other.positive / other.contacted - one.positive / one.contacted)
    .map(
      ({ key, contacted, replied, positive }) =>
        `- ${key} (${whyNowLabel(key)}): ${String(contacted)} people, ${share(replied, contacted)} replied, ${share(positive, contacted)} with interest`,
    );
}
