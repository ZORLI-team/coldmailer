/**
 * Site signals in a research run (CR-141): the `detect signals` step reads
 * the HTML of the pages `read pages` stored in R2 (no new request), checks
 * every catalog signal (`@ce/core/site-signals`), and puts the quotable
 * ones that are present (at most SITE_SIGNAL_EVIDENCE_MAX) after the
 * agent's evidence (CR-170), so the first email can cite one. Each
 * such snippet `supports` `signal:<code>`. `save` stores every observation,
 * present or absent, in `site_signals` with the brief.
 *
 * The workspace's own signals (CR-180) are looked for in the same pages. A
 * present one is evidence only when a person lets first emails cite it, and
 * supports `signal:<id>:<version>`; it goes before the catalog's.
 */
import { RESEARCH_EVIDENCE_MAX, SITE_SIGNAL_EVIDENCE_MAX } from "@ce/core/constants";
import type { FitSiteSignals } from "@ce/core/fit";
import {
  detectOwnSignals,
  detectSiteSignals,
  siteSignalOf,
  type OwnSignal,
  type OwnSignalObservation,
  type OwnSignalPage,
  type SignalReading,
  type SignalSource,
} from "@ce/core/site-signals";
import {
  and,
  eq,
  siteSignals,
  type ResearchPage,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { pageText, visibleText } from "../../features/offers/page/text.ts";
import type { KeptEvidence } from "./extract/evidence.ts";
import type { Extraction } from "./extract/pages.ts";
import type { PageCache, StoredPage } from "./fetch/cache.ts";

const SIGNAL_PREFIX = "signal:";

/** What a snippet backing a site signal `supports`: `signal:<code>`. */
export function signalSupports(code: string): string {
  return `${SIGNAL_PREFIX}${code}`;
}

/** What a snippet backing an own signal `supports` (CR-180): its id and the version it was seen at. */
export function ownSignalSupports({ id, version }: Pick<OwnSignal, "id" | "version">): string {
  return `${SIGNAL_PREFIX}${id}:${String(version)}`;
}

export function isSignalSupport(supports: string): boolean {
  return supports.startsWith(SIGNAL_PREFIX);
}

/** What a run saw: the catalog's signals, and the workspace's own (missing in runs from before CR-180). */
export interface ResearchSignals extends SignalReading {
  readonly own?: readonly OwnSignalObservation[];
}

/** A stored copy as signals read it, its visible text included. */
export function ownSignalPage(copy: StoredPage, title: string | null): OwnSignalPage {
  return {
    url: copy.url,
    title: title ?? pageText(copy.html).title,
    html: copy.html,
    text: visibleText(copy.html),
    hash: copy.hash,
    fetchedAt: copy.fetchedAt,
    rendered: copy.via === "browser",
  };
}

/** The label of the catalog site signal a snippet backs (`Takes bookings online`), or null for any other snippet. */
export function signalLabelOf(supports: string): string | null {
  if (!supports.startsWith(SIGNAL_PREFIX)) return null;
  return siteSignalOf(supports.slice(SIGNAL_PREFIX.length))?.label ?? null;
}

/** The signals the stored copies of the pages read show; null when none was read. */
export async function readSignals(
  cache: PageCache,
  pages: readonly ResearchPage[],
  own: readonly OwnSignal[] = [],
): Promise<ResearchSignals | null> {
  const stored: OwnSignalPage[] = [];
  for (const page of pages) {
    if (page.outcome !== "read") continue;
    const copy = await cache.stored(page.address);
    if (copy === null) continue;
    stored.push(ownSignalPage(copy, page.title));
  }
  if (stored.length === 0) return null;
  return { ...detectSiteSignals(stored), own: detectOwnSignals(own, stored) };
}

function evidenceOf(supports: string, source: SignalSource | null): Omit<KeptEvidence, "rank">[] {
  if (source === null) return [];
  return [
    {
      sourceUrl: source.url,
      pageTitle: source.title,
      snippet: source.quote,
      supports,
      capturedAt: source.fetchedAt,
      pageHash: source.hash,
    },
  ];
}

/** The present signals an email may cite, as evidence: own ones a person let it cite, then the catalog's. */
export function signalEvidence(reading: ResearchSignals): Omit<KeptEvidence, "rank">[] {
  const own = (reading.own ?? [])
    .filter(({ signal }) => signal.inFirstEmails)
    .flatMap(({ signal, source }) => evidenceOf(ownSignalSupports(signal), source));
  const catalog = reading.observations
    .filter((each) => each.present && siteSignalOf(each.code)?.quotable === true)
    .flatMap(({ code, source }) => evidenceOf(signalSupports(code), source));
  return [...own, ...catalog].slice(0, SITE_SIGNAL_EVIDENCE_MAX);
}

/** The extraction with the agent's snippets first, then the signals', ranked again; signals keep their places. */
export function withSignalEvidence(extraction: Extraction, reading: ResearchSignals): Extraction {
  const signals = signalEvidence(reading);
  if (signals.length === 0) return extraction;
  const quoted = new Set(signals.map((each) => each.snippet));
  const rest = extraction.evidence
    .filter((each) => !quoted.has(each.snippet) && !isSignalSupport(each.supports))
    .map((each) => ({
      sourceUrl: each.sourceUrl,
      pageTitle: each.pageTitle,
      snippet: each.snippet,
      supports: each.supports,
      fact: each.fact ?? null,
      happenedOn: each.happenedOn ?? null,
      capturedAt: each.capturedAt,
      pageHash: each.pageHash,
    }));
  return {
    ...extraction,
    evidence: [...rest.slice(0, RESEARCH_EVIDENCE_MAX - signals.length), ...signals].map(
      (each, at) => ({ ...each, rank: at + 1 }),
    ),
  };
}

/** The run's observations, replacing any the same run stored before (a step run again). */
export function signalQueries(
  workspace: ScopedRepository,
  ids: { readonly companyId: string; readonly run: number; readonly runId: string },
  reading: ResearchSignals,
  now: number,
): ScopedQuery<unknown>[] {
  return [
    workspace.delete(
      siteSignals,
      and(eq(siteSignals.companyId, ids.companyId), eq(siteSignals.run, ids.run)),
    ),
    ...workspace.insertMany(
      siteSignals,
      [
        ...reading.observations.map((each) => ({ ...each, version: 0 })),
        ...(reading.own ?? []).map(({ signal, present, source }) => ({
          code: signal.id,
          version: signal.version,
          present,
          source,
        })),
      ].map(({ code, version, present, source }) => ({
        companyId: ids.companyId,
        run: ids.run,
        runId: ids.runId,
        code,
        version,
        present,
        sourceUrl: source?.url ?? null,
        pageTitle: source?.title ?? null,
        snippet: source?.quote ?? null,
        capturedAt: source?.fetchedAt ?? null,
        pageHash: source?.hash ?? null,
        pagesChecked: reading.pagesChecked,
        rendered: reading.rendered,
        observedAt: now,
      })),
    ),
  ];
}

/** What fit scoring reads of a reading (CR-141): the codes seen and not seen, over the pages read. */
export function fitSignalsOf(reading: ResearchSignals | null): FitSiteSignals | null {
  if (reading === null) return null;
  const own = (reading.own ?? []).map(({ signal, present }) => ({ code: signal.id, present }));
  const seen = [...reading.observations, ...own];
  return {
    present: seen.filter((each) => each.present).map((each) => each.code),
    absent: seen.filter((each) => !each.present).map((each) => each.code),
    pagesChecked: reading.pagesChecked,
    names: Object.fromEntries((reading.own ?? []).map(({ signal }) => [signal.id, signal.name])),
  };
}
