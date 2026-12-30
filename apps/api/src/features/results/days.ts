/**
 * The period day by day (CR-206): how many emails left, and how many people
 * contacted that day replied, so a chart shows the direction and not only
 * the sum. Every day of the period is in the answer, quiet ones with zeros.
 */
import { and, eq, gte, resultCounts, type ScopedRepository } from "@ce/db";
import { MS_PER_DAY } from "@ce/core/time";
import { ALL_CAMPAIGNS, dayOf } from "./keys.ts";
import type { ResultsQuery } from "./answer.ts";

export interface DayCounts {
  /** The UTC day, `YYYY-MM-DD`. */
  readonly day: string;
  readonly sent: number;
  readonly replied: number;
  readonly positive: number;
}

/** The first day of a period of `days` UTC days ending today. */
export function periodStart(now: number, days: number): string {
  return dayOf(now - (days - 1) * MS_PER_DAY);
}

export async function byDay(
  workspace: ScopedRepository,
  { campaignId, days, now }: ResultsQuery,
): Promise<DayCounts[]> {
  const from = periodStart(now, days);
  const rows = await workspace.select(resultCounts, {
    where: and(
      eq(resultCounts.campaign, campaignId ?? ALL_CAMPAIGNS),
      eq(resultCounts.dimension, "total"),
      gte(resultCounts.day, from),
    ),
    limit: days,
  });
  const counted = new Map(rows.map((row) => [row.day, row]));
  const first = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: days }, (_, index) => {
    const day = dayOf(first + index * MS_PER_DAY);
    const row = counted.get(day);
    return {
      day,
      sent: row?.sent ?? 0,
      replied: row?.replied ?? 0,
      positive: row?.positive ?? 0,
    };
  });
}
