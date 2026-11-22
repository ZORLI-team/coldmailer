/**
 * Sending volume per domain (T-054 step 3, CR-046, CR-049): every
 * `message.sent` adds one to its sending domain's count for the UTC day,
 * and the send that brings a domain to DOMAIN_WARN_DAILY_VOLUME logs a
 * warning; the results API lists the domains at or over it today.
 */
import { DOMAIN_WARN_DAILY_VOLUME } from "@ce/core/constants";
import type { Logger } from "@ce/core/logger";
import { and, eq, resultCounts, type ScopedQuery, type ScopedRepository, gte } from "@ce/db";
import { countQueries } from "./counts.ts";
import { ALL_CAMPAIGNS } from "./keys.ts";

/** The queries that count one send from `domain` on `day`, warning when it reaches the limit. */
export async function domainSendQueries(
  workspace: ScopedRepository,
  input: { domain: string; day: string; logger: Logger },
): Promise<ScopedQuery<unknown>[]> {
  const today = await workspace.select(resultCounts, {
    where: and(
      eq(resultCounts.campaign, ALL_CAMPAIGNS),
      eq(resultCounts.day, input.day),
      eq(resultCounts.dimension, "domain"),
      eq(resultCounts.key, input.domain),
    ),
    limit: 1,
  });
  const sent = (today[0]?.sent ?? 0) + 1;
  if (sent === DOMAIN_WARN_DAILY_VOLUME)
    input.logger.warn("sending domain reached its daily volume", {
      domain: input.domain,
      sent,
      limit: DOMAIN_WARN_DAILY_VOLUME,
    });
  return countQueries(
    workspace,
    { day: input.day, campaignId: null, allOnly: true },
    [{ dimension: "domain", key: input.domain }],
    { sent: 1 },
  );
}

/** The workspace's sending domains at or over DOMAIN_WARN_DAILY_VOLUME on `day`. */
export async function busyDomains(
  workspace: ScopedRepository,
  day: string,
): Promise<{ domain: string; sent: number; limit: number }[]> {
  const rows = await workspace.select(resultCounts, {
    where: and(
      eq(resultCounts.campaign, ALL_CAMPAIGNS),
      eq(resultCounts.day, day),
      eq(resultCounts.dimension, "domain"),
      gte(resultCounts.sent, DOMAIN_WARN_DAILY_VOLUME),
    ),
    orderBy: [resultCounts.key],
  });
  return rows.map((row) => ({ domain: row.key, sent: row.sent, limit: DOMAIN_WARN_DAILY_VOLUME }));
}
