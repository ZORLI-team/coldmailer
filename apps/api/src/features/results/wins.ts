/**
 * The wins of a period (CR-255), counted straight from `wins`: a win can be
 * lost or taken back, so nothing is added up beforehand. Like replies, one
 * counts on the day of the first email of the outreach it came from; a win
 * with someone nobody emailed is on their company's page only.
 */
import { RESULTS_COUNT_ROWS_MAX } from "@ce/core/constants";
import {
  and,
  countAll,
  countDistinct,
  eq,
  gte,
  isNotNull,
  minOf,
  wins,
  type ScopedRepository,
  type SQLiteColumn,
} from "@ce/db";
import { periodStart } from "./days.ts";
import type { ResultsQuery } from "./answer.ts";

export interface WinGroup {
  goal: string;
  goalName: string;
  win: string;
  label: string;
  count: number;
  /** How often it happened: more than `count` when someone did it again (CR-259). */
  times: number;
}

export interface Won {
  /** People, or companies, with at least one win. */
  readonly total: number;
  readonly byPersona: ReadonlyMap<string, number>;
  readonly byCampaign: ReadonlyMap<string, number>;
  readonly byWin: WinGroup[];
}

export async function winsIn(
  workspace: ScopedRepository,
  { campaignId, now, days }: ResultsQuery,
): Promise<Won> {
  const counted = and(
    eq(wins.status, "won"),
    gte(wins.day, periodStart(now, days)),
    campaignId === null ? undefined : eq(wins.campaignId, campaignId),
  );
  const people = countDistinct(wins.subjectId);
  const per = async (key: SQLiteColumn) => {
    const rows = await workspace.aggregate(
      wins,
      { key: minOf(key), people },
      {
        where: and(counted, isNotNull(key)),
        groupBy: [key],
        limit: RESULTS_COUNT_ROWS_MAX,
      },
    );
    return new Map(rows.map((row): [string, number] => [row.key ?? "", row.people]));
  };
  const [[total], byPersona, byCampaign, byWin] = await Promise.all([
    workspace.aggregate(wins, { people }, { where: counted, groupBy: [], limit: 1 }),
    per(wins.personaId),
    per(wins.campaignId),
    workspace.aggregate(
      wins,
      {
        goal: wins.goal,
        win: wins.win,
        goalName: minOf(wins.goalName),
        label: minOf(wins.winName),
        count: people,
        times: countAll,
      },
      { where: counted, groupBy: [wins.goal, wins.win], limit: RESULTS_COUNT_ROWS_MAX },
    ),
  ]);
  return {
    total: total?.people ?? 0,
    byPersona,
    byCampaign,
    byWin: byWin
      .map((row) => ({ ...row, goalName: row.goalName ?? row.goal, label: row.label ?? row.win }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
}
