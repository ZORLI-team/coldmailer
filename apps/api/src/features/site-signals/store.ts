/**
 * A company's current site signals (CR-141): for each catalog signal, its
 * row of the latest research run that observed it (`site_signals`), and
 * the filter that picks companies by a signal present or absent.
 */
import { isOwnSignalId, isSiteSignalCode } from "@ce/core/site-signals";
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
import { assertOwnSignals, ownSignalsOf } from "./own/store.ts";

export type SiteSignalRow = Row<typeof siteSignals>;

/** Which companies a list keeps: with a signal present, and/or with one seen absent. */
export interface SignalFilter {
  readonly present: string | null;
  readonly absent: string | null;
  /** The current version of each own signal named (CR-180), by id. */
  readonly versions?: ReadonlyMap<string, number>;
}

export const NO_SIGNAL_FILTER: SignalFilter = Object.freeze({ present: null, absent: null });

/** The filter on `companies`, or undefined when it keeps every company. */
export function signalFilterOf(filter: SignalFilter): ReturnType<typeof and> {
  const versionOf = (code: string) => filter.versions?.get(code) ?? 0;
  const parts = [
    filter.present === null
      ? undefined
      : siteSignalIs(
          companies.id,
          companies.workspaceId,
          filter.present,
          true,
          versionOf(filter.present),
        ),
    filter.absent === null
      ? undefined
      : siteSignalIs(
          companies.id,
          companies.workspaceId,
          filter.absent,
          false,
          versionOf(filter.absent),
        ),
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : and(...parts);
}

/** The filter with the versions its own signals are at; one not in use here is refused (CR-180). */
export async function withOwnVersions(
  workspace: ScopedRepository,
  filter: SignalFilter,
): Promise<SignalFilter> {
  const own = [filter.present, filter.absent].filter((code) => code !== null).filter(isOwnSignalId);
  if (own.length === 0) return filter;
  await assertOwnSignals(workspace, own);
  const rows = await ownSignalsOf(workspace);
  return { ...filter, versions: new Map(rows.map((row) => [row.id, row.version])) };
}

/**
 * Each company's latest observation of every signal, in code order: the
 * catalog's and, at every version it was looked for with, the workspace's own.
 */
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
        siteSignals.version,
      ),
    ),
    orderBy: [asc(siteSignals.companyId), asc(siteSignals.code)],
  });
  for (const row of rows) {
    if (!isSiteSignalCode(row.code) && !isOwnSignalId(row.code)) continue;
    const list = found.get(row.companyId) ?? [];
    list.push(row);
    found.set(row.companyId, list);
  }
  return found;
}
