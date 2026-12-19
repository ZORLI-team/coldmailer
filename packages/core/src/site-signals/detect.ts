/**
 * Site signal detection (CR-141): every catalog signal checked against the
 * HTML of the pages research stored, in the order they were read (the home
 * page first). A signal is present when any of its patterns matches a
 * page; its quote is the tag that matched (or, when that tag is longer than
 * RESEARCH_SNIPPET_MAX_CHARACTERS, the text around the match), word for
 * word from the stored HTML with whitespace folded, so it can be checked
 * against the stored page like any evidence. A signal no page shows is
 * observed as absent, over the pages read.
 */
import { RESEARCH_SNIPPET_MAX_CHARACTERS } from "../constants/index.ts";
import { SITE_SIGNALS, type SiteSignalDefinition } from "./catalog.ts";

/** One stored page, as research read it. */
export interface SignalPage {
  readonly url: string;
  readonly title: string | null;
  readonly html: string;
  /** SHA-256 (hex) of the stored HTML. */
  readonly hash: string;
  /** When the stored copy was fetched (ms). */
  readonly fetchedAt: number;
  /** Whether it was read through a real browser (Browser Run). */
  readonly rendered: boolean;
}

/** Where a present signal was seen. */
export interface SignalSource {
  readonly url: string;
  readonly title: string | null;
  /** The matched HTML, whitespace folded; it appears in the stored page. */
  readonly quote: string;
  readonly hash: string;
  readonly fetchedAt: number;
}

export interface SignalObservation {
  readonly code: string;
  readonly present: boolean;
  /** The first page that shows it, or null when absent. */
  readonly source: SignalSource | null;
}

export interface SignalReading {
  readonly observations: readonly SignalObservation[];
  /** How many pages were checked. */
  readonly pagesChecked: number;
  /** Whether any page checked was read through a real browser. */
  readonly rendered: boolean;
}

const fold = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The tag around `[start, end)` of `html`, or the text around it when the tag is too long. */
export function quoteAround(html: string, start: number, end: number): string {
  const max = RESEARCH_SNIPPET_MAX_CHARACTERS;
  const open = html.lastIndexOf("<", start);
  const close = html.indexOf(">", end - 1);
  const closeBefore = html.lastIndexOf(">", start - 1);
  if (open !== -1 && close !== -1 && closeBefore < open) {
    const tag = fold(html.slice(open, close + 1));
    if (tag.length <= max) return tag;
  }
  const room = Math.max(0, max - (end - start));
  const from = Math.max(0, start - Math.floor(room / 2));
  return fold(html.slice(from, Math.min(html.length, from + max))).slice(0, max);
}

function firstHit(
  definition: SiteSignalDefinition,
  pages: readonly SignalPage[],
): SignalSource | null {
  for (const page of pages) {
    let best: { start: number; end: number } | null = null;
    for (const pattern of definition.patterns) {
      const match = new RegExp(pattern.source, pattern.flags.replace("g", "")).exec(page.html);
      if (match !== null && (best === null || match.index < best.start))
        best = { start: match.index, end: match.index + match[0].length };
    }
    if (best !== null)
      return {
        url: page.url,
        title: page.title,
        quote: quoteAround(page.html, best.start, best.end),
        hash: page.hash,
        fetchedAt: page.fetchedAt,
      };
  }
  return null;
}

/** Every catalog signal, present or absent, over `pages`. */
export function detectSiteSignals(pages: readonly SignalPage[]): SignalReading {
  return {
    observations: SITE_SIGNALS.map((definition) => {
      const source = firstHit(definition, pages);
      return { code: definition.code, present: source !== null, source };
    }),
    pagesChecked: pages.length,
    rendered: pages.some((page) => page.rendered),
  };
}
