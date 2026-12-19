/**
 * A company's current site signals (CR-141): for each catalog signal, its
 * row of the latest research run that observed it (`site_signals`), and
 * the filter that picks companies by a signal present or absent.
 */
import { isSiteSignalCode } from "@ce/core/site-signals";
import {
  and,
  asc,
  companies,
  inJsonList,
  isLatestSiteSignal,
  siteSignals,
  siteSignalIs,
  type Row,
  type ScopedRepository,
} from "@ce/db";

export type SiteSignalRow = Row<typeof siteSignals>;

/** Which companies a list keeps: with a signal present, and/or with one seen absent. */
export interface SignalFilter {
  readonly present: string | null;
  readonly absent: string | null;
}

export const NO_SIGNAL_FILTER: SignalFilter = Object.freeze({ present: null, absent: null });

/** The filter on `companies`, or undefined when it keeps every company. */
export function signalFilterOf(filter: SignalFilter): ReturnType<typeof and> {
  const parts = [
    filter.present === null
      ? undefined
      : siteSignalIs(companies.id, companies.workspaceId, filter.present, true),
    filter.absent === null
      ? undefined
      : siteSignalIs(companies.id, companies.workspaceId, filter.absent, false),
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : and(...parts);
}

/** Each company's latest observation of every signal, in catalog code order. */
export async function currentSignals(
  workspace: ScopedRepository,
  companyIds: readonly string[],
): Promise<Map<string, SiteSignalRow[]>> {
  const found = new Map<string, SiteSignalRow[]>();
  if (companyIds.length === 0) return found;
  const rows = await workspace.select(siteSignals, {
    where: and(
      inJsonList(siteSignals.companyId, companyIds),
      isLatestSiteSignal(
        siteSignals.run,
        siteSignals.workspaceId,
        siteSignals.companyId,
        siteSignals.code,
      ),
    ),
    orderBy: [asc(siteSignals.companyId), asc(siteSignals.code)],
  });
  for (const row of rows) {
    if (!isSiteSignalCode(row.code)) continue;
    const list = found.get(row.companyId) ?? [];
    list.push(row);
    found.set(row.companyId, list);
  }
  return found;
}
