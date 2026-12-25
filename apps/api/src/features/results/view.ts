/**
 * `GET /v1/results` (F-043): the counters of one campaign (or every one)
 * over the last N UTC days, summed per group, with names for the groups:
 * personas and mailboxes by their current names, angles and subject lines by
 * the text kept with the count, steps by position, writers by their name.
 * Only `result_counts` is read, so the answer costs at most
 * RESULTS_COUNT_ROWS_MAX rows whatever was sent; a longer period is
 * answered partly (`partial`). Opens and clicks are not in it (AC-F043-1).
 */
import { RESULTS_COUNT_ROWS_MAX } from "@ce/core/constants";
import { FIRST_EMAIL_REASONS } from "@ce/core/tasks";
import {
  and,
  campaigns,
  eq,
  gte,
  inJsonList,
  mailboxes,
  ne,
  personas,
  minOf,
  resultCounts,
  sumOf,
  type ScopedRepository,
} from "@ce/db";
import { PERSON_WRITER } from "../approval/store.ts";
import { busyDomains } from "./domains.ts";
import { ALL_CAMPAIGNS, NO_CAMPAIGN, dayOf, type ResultDimension } from "./keys.ts";
import { topSubjects } from "./subjects.ts";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ResultsQuery {
  /** A `cmp_` id, or null for every campaign. */
  campaignId: string | null;
  days: number;
  now: number;
}

export interface Rates {
  sent: number;
  /** People whose first email went in the period: what a reply rate divides by (CR-139). */
  contacted: number;
  replied: number;
  positive: number;
  unsubscribed: number;
  /** People an email to whom failed for good (CR-163). */
  bounced: number;
  /** People with a meeting booked by them, or by a colleague of theirs (CR-158). */
  meetings: number;
}

export interface RateGroup extends Rates {
  key: string;
  label: string;
}

export interface ModelGroup {
  key: string;
  kind: "reply" | "first_email";
  model: string;
  /** Who wrote them, for people: the agent's name, or the model's for old drafts. */
  label: string;
  drafts: number;
  unedited: number;
}

export interface ResultsView {
  campaignId: string | null;
  days: number;
  from: string;
  to: string;
  partial: boolean;
  totals: Rates;
  byPersona: RateGroup[];
  byAngle: RateGroup[];
  /** By why each first email was written when it was (CR-189). */
  byWhyNow: RateGroup[];
  /** The subject lines most people were contacted with, RESULTS_SUBJECTS_MAX at most (CR-163). */
  bySubject: RateGroup[];
  byStep: RateGroup[];
  byMailbox: RateGroup[];
  byModel: ModelGroup[];
  /** Each campaign's own totals, most sent first; empty when one campaign is asked for (CR-150). */
  byCampaign: RateGroup[];
  busyDomains: { domain: string; sent: number; limit: number }[];
}

/** The first day of a period of `days` UTC days ending today. */
export function periodStart(now: number, days: number): string {
  return dayOf(now - (days - 1) * MS_PER_DAY);
}

interface Summed extends Rates {
  key: string;
  label: string | null;
  drafts: number;
  unedited: number;
}

/**
 * The period's counters summed per dimension and key by the database: one
 * row per group, however many days and sends (CR-123, PERF-2). At most
 * RESULTS_COUNT_ROWS_MAX groups are read; beyond that the answer is partial.
 */
async function summedGroups(
  workspace: ScopedRepository,
  query: ResultsQuery,
): Promise<{ summed: Map<ResultDimension, Map<string, Summed>>; partial: boolean }> {
  const rows = await workspace.aggregate(
    resultCounts,
    {
      dimension: resultCounts.dimension,
      key: resultCounts.key,
      label: minOf(resultCounts.label),
      sent: sumOf(resultCounts.sent),
      contacted: sumOf(resultCounts.contacted),
      replied: sumOf(resultCounts.replied),
      positive: sumOf(resultCounts.positive),
      unsubscribed: sumOf(resultCounts.unsubscribed),
      bounced: sumOf(resultCounts.bounced),
      meetings: sumOf(resultCounts.meetings),
      drafts: sumOf(resultCounts.drafts),
      unedited: sumOf(resultCounts.unedited),
    },
    {
      where: and(
        eq(resultCounts.campaign, query.campaignId ?? ALL_CAMPAIGNS),
        gte(resultCounts.day, periodStart(query.now, query.days)),
        ne(resultCounts.dimension, "domain"),
        // Read on its own (`topSubjects`): AI-written lines can be one per contact.
        ne(resultCounts.dimension, "subject"),
      ),
      groupBy: [resultCounts.dimension, resultCounts.key],
      limit: RESULTS_COUNT_ROWS_MAX + 1,
    },
  );
  const summed = new Map<ResultDimension, Map<string, Summed>>();
  for (const row of rows.slice(0, RESULTS_COUNT_ROWS_MAX)) {
    const dimension = row.dimension as ResultDimension;
    const groups = summed.get(dimension) ?? new Map<string, Summed>();
    summed.set(dimension, groups);
    groups.set(row.key, row);
  }
  return { summed, partial: rows.length > RESULTS_COUNT_ROWS_MAX };
}

const rates = (group: Summed): Rates => ({
  sent: group.sent,
  contacted: group.contacted,
  replied: group.replied,
  positive: group.positive,
  unsubscribed: group.unsubscribed,
  bounced: group.bounced,
  meetings: group.meetings,
});

async function namesOf(
  workspace: ScopedRepository,
  personaIds: string[],
  mailboxIds: string[],
): Promise<Map<string, string>> {
  const [personaRows, mailboxRows] = await Promise.all([
    personaIds.length === 0
      ? []
      : workspace.select(personas, { where: inJsonList(personas.id, personaIds) }),
    mailboxIds.length === 0
      ? []
      : workspace.select(mailboxes, { where: inJsonList(mailboxes.id, mailboxIds) }),
  ]);
  return new Map([
    ...personaRows.map((row): [string, string] => [row.id, row.name]),
    ...mailboxRows.map((row): [string, string] => [row.id, row.address]),
  ]);
}

/**
 * Who wrote it, for people: the agent's name, "A person" for a task a person
 * did, and the model's own id for drafts from before the built-in AI was
 * removed (CR-186).
 */
export function modelLabelOf(model: string): string {
  const split = model.indexOf("/");
  if (split <= 0) return model;
  const writer = model.slice(split + 1);
  return model.startsWith(`${PERSON_WRITER}/`) || writer === PERSON_WRITER ? "A person" : writer;
}

/** The reason in words, for people. */
export const whyNowLabel = (key: string): string =>
  Object.entries(FIRST_EMAIL_REASONS).find(([reason]) => reason === key)?.[1] ?? key;

const bySent = (a: RateGroup, b: RateGroup) => b.sent - a.sent || a.label.localeCompare(b.label);

/**
 * Every campaign's totals for the period in one read (CR-150), so the
 * campaigns list and an agent need not ask once per campaign. Counts of
 * sends outside any campaign are left out.
 */
async function campaignTotals(
  workspace: ScopedRepository,
  query: ResultsQuery,
): Promise<RateGroup[]> {
  const rows = await workspace.aggregate(
    resultCounts,
    {
      key: resultCounts.campaign,
      sent: sumOf(resultCounts.sent),
      contacted: sumOf(resultCounts.contacted),
      replied: sumOf(resultCounts.replied),
      positive: sumOf(resultCounts.positive),
      unsubscribed: sumOf(resultCounts.unsubscribed),
      bounced: sumOf(resultCounts.bounced),
      meetings: sumOf(resultCounts.meetings),
    },
    {
      where: and(
        eq(resultCounts.dimension, "total"),
        ne(resultCounts.campaign, ALL_CAMPAIGNS),
        ne(resultCounts.campaign, NO_CAMPAIGN),
        gte(resultCounts.day, periodStart(query.now, query.days)),
      ),
      groupBy: [resultCounts.campaign],
      limit: RESULTS_COUNT_ROWS_MAX,
    },
  );
  if (rows.length === 0) return [];
  const named = await workspace.select(campaigns, {
    where: inJsonList(
      campaigns.id,
      rows.map((row) => row.key),
    ),
  });
  const names = new Map(named.map((row): [string, string] => [row.id, row.name]));
  return rows.map((row) => ({ ...row, label: names.get(row.key) ?? row.key })).sort(bySent);
}

export async function resultsView(
  workspace: ScopedRepository,
  query: ResultsQuery,
): Promise<ResultsView> {
  const { summed, partial } = await summedGroups(workspace, query);
  const groupsOf = (dimension: ResultDimension) => [...(summed.get(dimension)?.values() ?? [])];
  const names = await namesOf(
    workspace,
    groupsOf("persona").map((group) => group.key),
    groupsOf("mailbox").map((group) => group.key),
  );
  const named = (dimension: ResultDimension, label: (group: Summed) => string) =>
    groupsOf(dimension).map((group) => ({ key: group.key, label: label(group), ...rates(group) }));
  const total = groupsOf("total")[0];
  return {
    campaignId: query.campaignId,
    days: query.days,
    from: periodStart(query.now, query.days),
    to: dayOf(query.now),
    partial,
    totals:
      total === undefined
        ? {
            sent: 0,
            contacted: 0,
            replied: 0,
            positive: 0,
            unsubscribed: 0,
            bounced: 0,
            meetings: 0,
          }
        : rates(total),
    byPersona: named("persona", (group) => names.get(group.key) ?? group.key).sort(bySent),
    byAngle: named("angle", (group) => group.label ?? group.key).sort(bySent),
    byWhyNow: named("why_now", (group) => whyNowLabel(group.key)).sort(bySent),
    bySubject: await topSubjects(
      workspace,
      query.campaignId ?? ALL_CAMPAIGNS,
      periodStart(query.now, query.days),
    ),
    byStep: named("step", (group) => group.key).sort((a, b) => Number(a.key) - Number(b.key)),
    byMailbox: named("mailbox", (group) => names.get(group.key) ?? group.key).sort(bySent),
    byModel: groupsOf("model")
      .map((group) => {
        const split = group.key.indexOf(":");
        const kind = group.key.slice(0, split) === "reply" ? "reply" : "first_email";
        const model = group.key.slice(split + 1);
        return {
          key: group.key,
          kind,
          model,
          label: modelLabelOf(model),
          drafts: group.drafts,
          unedited: group.unedited,
        } satisfies ModelGroup;
      })
      .sort((a, b) => b.drafts - a.drafts || a.key.localeCompare(b.key)),
    byCampaign: query.campaignId === null ? await campaignTotals(workspace, query) : [],
    busyDomains: await busyDomains(workspace, dayOf(query.now)),
  };
}
