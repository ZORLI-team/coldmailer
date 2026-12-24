/**
 * Own site signals over pages research already stored (CR-180): trying one
 * before it is saved, and checking the companies researched before it
 * existed. Neither asks a website or a model for anything. A copy is read
 * while it is younger than PAGE_CACHE_DAYS. When some of a company's copies
 * are gone, a match in the others still counts, but no match says nothing:
 * the company stays "not checked" until its next research.
 */
import { OWN_SIGNAL_COMPANIES_PER_CHECK } from "@ce/core/constants";
import {
  detectOwnSignals,
  type OwnSignal,
  type OwnSignalPage,
  type OwnSignalTerms,
} from "@ce/core/site-signals";
import {
  and,
  companies,
  desc,
  eq,
  hasSiteSignals,
  isNotNull,
  isNull,
  lt,
  not,
  researchBriefs,
  siteSignalChecked,
  siteSignals,
  type ScopedRepository,
} from "@ce/db";
import type { PageCache, StoredPage } from "../../../workflows/research/fetch/cache.ts";
import { ownSignalPage } from "../../../workflows/research/signals.ts";
import { detectable, type OwnSignalRow } from "./store.ts";

type CompanyRow = typeof companies.$inferSelect;

/** The pages of a company's latest saved research. */
interface CompanyPages {
  readonly run: number;
  readonly pages: OwnSignalPage[];
  /** Whether every page that run read is still kept. */
  readonly complete: boolean;
}

async function pagesOf(
  repository: ScopedRepository,
  cache: PageCache,
  companyId: string,
): Promise<CompanyPages | null> {
  const [brief] = await repository.select(researchBriefs, {
    where: and(eq(researchBriefs.companyId, companyId), isNotNull(researchBriefs.savedRun)),
    orderBy: [desc(researchBriefs.savedRun)],
    limit: 1,
  });
  if (brief === undefined || brief.savedRun === null) return null;
  const read = brief.pages.filter((page) => page.outcome === "read");
  const copies = await Promise.all(
    read.map(async (page) => ({ page, copy: await cache.fresh(page.address) })),
  );
  const kept = copies.filter(
    (each): each is typeof each & { copy: StoredPage } => each.copy !== null,
  );
  return {
    run: brief.savedRun,
    pages: kept.map(({ page, copy }) => ownSignalPage(copy, page.title)),
    complete: kept.length === read.length && kept.length > 0,
  };
}

/** The next companies research has read, newest first, a page at a time. */
async function researchedCompanies(
  repository: ScopedRepository,
  before: string | null,
  unchecked: OwnSignal | null,
): Promise<{ rows: CompanyRow[]; next: string | null }> {
  const found = await repository.select(companies, {
    where: and(
      before === null ? undefined : lt(companies.id, before),
      isNull(companies.archivedAt),
      hasSiteSignals(companies.id, companies.workspaceId),
      unchecked === null
        ? undefined
        : not(
            siteSignalChecked(companies.id, companies.workspaceId, unchecked.id, unchecked.version),
          ),
    ),
    orderBy: [desc(companies.id)],
    limit: OWN_SIGNAL_COMPANIES_PER_CHECK + 1,
  });
  const rows = found.slice(0, OWN_SIGNAL_COMPANIES_PER_CHECK);
  return { rows, next: found.length > rows.length ? (rows.at(-1)?.id ?? null) : null };
}

export interface TriedCompany {
  readonly companyId: string;
  readonly name: string;
  readonly quote: string;
  readonly sourceUrl: string;
}

/** Which of the newest researched companies `terms` match, and the words they match on. Saves nothing. */
export async function tryOwnSignal(
  repository: ScopedRepository,
  cache: PageCache,
  terms: OwnSignalTerms,
): Promise<{ checked: number; matches: TriedCompany[] }> {
  const { rows } = await researchedCompanies(repository, null, null);
  const signal: OwnSignal = { ...terms, id: "", version: 0, name: "", inFirstEmails: false };
  let checked = 0;
  const matches: TriedCompany[] = [];
  for (const company of rows) {
    const read = await pagesOf(repository, cache, company.id);
    if (read === null || read.pages.length === 0) continue;
    checked += 1;
    const source = detectOwnSignals([signal], read.pages)[0]?.source ?? null;
    if (source !== null)
      matches.push({
        companyId: company.id,
        name: company.name ?? company.domain,
        quote: source.quote,
        sourceUrl: source.url,
      });
  }
  return { checked, matches };
}

export interface StoredPagesCheck {
  readonly checked: number;
  readonly found: number;
  /** Companies left "not checked": too few of their pages are still kept. */
  readonly notKept: number;
  /** The `before` of the next call, or null when every company was looked at. */
  readonly next: string | null;
}

/** Looks for the signal at the next companies not checked for it yet, and saves what it saw. */
export async function checkStoredPages(
  repository: ScopedRepository,
  cache: PageCache,
  row: OwnSignalRow,
  before: string | null,
  now: number,
): Promise<StoredPagesCheck> {
  const signal = detectable(row);
  const { rows, next } = await researchedCompanies(repository, before, signal);
  let checked = 0;
  let found = 0;
  for (const company of rows) {
    const read = await pagesOf(repository, cache, company.id);
    const [seen] = read === null ? [] : detectOwnSignals([signal], read.pages);
    if (read === null || seen === undefined || (!seen.present && !read.complete)) continue;
    // The run that stored these pages observed the catalog's signals on them.
    const [beside] = await repository.select(siteSignals, {
      where: and(eq(siteSignals.companyId, company.id), eq(siteSignals.run, read.run)),
      limit: 1,
    });
    if (beside === undefined) continue;
    const { source, present } = seen;
    await repository.insert(
      siteSignals,
      {
        companyId: company.id,
        run: read.run,
        runId: beside.runId,
        code: signal.id,
        version: signal.version,
        present,
        sourceUrl: source?.url ?? null,
        pageTitle: source?.title ?? null,
        snippet: source?.quote ?? null,
        capturedAt: source?.fetchedAt ?? null,
        pageHash: source?.hash ?? null,
        pagesChecked: read.pages.length,
        rendered: read.pages.some((page) => page.rendered),
        observedAt: now,
      },
      { ignoreConflicts: true },
    );
    checked += 1;
    if (present) found += 1;
  }
  return { checked, found, notKept: rows.length - checked, next };
}
