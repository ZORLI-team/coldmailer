/**
 * Site signals in a research run (CR-141): the `detect signals` step reads
 * the HTML of the pages `read pages` stored in R2 (no new request), checks
 * every catalog signal (`@ce/core/site-signals`), and puts the quotable
 * ones that are present (at most SITE_SIGNAL_EVIDENCE_MAX) after the
 * model's evidence (CR-170), so the first email can cite one. Each
 * such snippet `supports` `signal:<code>`. `save` stores every observation,
 * present or absent, in `site_signals` with the brief.
 */
import { RESEARCH_EVIDENCE_MAX, SITE_SIGNAL_EVIDENCE_MAX } from "@ce/core/constants";
import type { FitSiteSignals } from "@ce/core/fit";
import {
  detectSiteSignals,
  siteSignalOf,
  type SignalPage,
  type SignalReading,
} from "@ce/core/site-signals";
import {
  and,
  eq,
  siteSignals,
  type ResearchPage,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { pageText } from "../../features/offers/page/text.ts";
import type { KeptEvidence } from "./extract/evidence.ts";
import type { Extraction } from "./extract/extract.ts";
import type { PageCache } from "./fetch/cache.ts";

const SIGNAL_PREFIX = "signal:";

/** What a snippet backing a site signal `supports`: `signal:<code>`. */
export function signalSupports(code: string): string {
  return `${SIGNAL_PREFIX}${code}`;
}

/** The label of the site signal a snippet backs (`Takes bookings online`), or null for any other snippet. */
export function signalLabelOf(supports: string): string | null {
  if (!supports.startsWith(SIGNAL_PREFIX)) return null;
  return siteSignalOf(supports.slice(SIGNAL_PREFIX.length))?.label ?? null;
}

/** The signals the stored copies of the pages read show; null when none was read. */
export async function readSignals(
  cache: PageCache,
  pages: readonly ResearchPage[],
): Promise<SignalReading | null> {
  const stored: SignalPage[] = [];
  for (const page of pages) {
    if (page.outcome !== "read") continue;
    const copy = await cache.stored(page.address);
    if (copy === null) continue;
    stored.push({
      url: copy.url,
      title: page.title ?? pageText(copy.html).title,
      html: copy.html,
      hash: copy.hash,
      fetchedAt: copy.fetchedAt,
      rendered: copy.via === "browser",
    });
  }
  return stored.length === 0 ? null : detectSiteSignals(stored);
}

/** The present, quotable signals as evidence, best first (catalog order). */
export function signalEvidence(reading: SignalReading): Omit<KeptEvidence, "rank">[] {
  return reading.observations
    .filter((each) => each.present && siteSignalOf(each.code)?.quotable === true)
    .flatMap(({ code, source }) =>
      source === null
        ? []
        : [
            {
              sourceUrl: source.url,
              pageTitle: source.title,
              snippet: source.quote,
              supports: signalSupports(code),
              capturedAt: source.fetchedAt,
              pageHash: source.hash,
            },
          ],
    )
    .slice(0, SITE_SIGNAL_EVIDENCE_MAX);
}

/** The extraction with the model's snippets first, then the signals', ranked again; signals keep their places. */
export function withSignalEvidence(extraction: Extraction, reading: SignalReading): Extraction {
  const signals = signalEvidence(reading);
  if (signals.length === 0) return extraction;
  const quoted = new Set(signals.map((each) => each.snippet));
  const rest = extraction.evidence
    .filter((each) => !quoted.has(each.snippet) && signalLabelOf(each.supports) === null)
    .map((each) => ({
      sourceUrl: each.sourceUrl,
      pageTitle: each.pageTitle,
      snippet: each.snippet,
      supports: each.supports,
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
  reading: SignalReading,
  now: number,
): ScopedQuery<unknown>[] {
  return [
    workspace.delete(
      siteSignals,
      and(eq(siteSignals.companyId, ids.companyId), eq(siteSignals.run, ids.run)),
    ),
    ...workspace.insertMany(
      siteSignals,
      reading.observations.map(({ code, present, source }) => ({
        companyId: ids.companyId,
        run: ids.run,
        runId: ids.runId,
        code,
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
export function fitSignalsOf(reading: SignalReading | null): FitSiteSignals | null {
  if (reading === null) return null;
  return {
    present: reading.observations.filter((each) => each.present).map((each) => each.code),
    absent: reading.observations.filter((each) => !each.present).map((each) => each.code),
    pagesChecked: reading.pagesChecked,
  };
}
