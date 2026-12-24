/**
 * Evidence verification and ranking (AC-F037-3): a quote the model gave is
 * kept only when it appears, word for word (whitespace folded), in the text
 * of the stored page it names, and is at most
 * RESEARCH_SNIPPET_MAX_CHARACTERS long; repeats are dropped. What is kept
 * carries the page's address, title, capture time and the SHA-256 of the
 * stored page. Snippets are ranked best first: those that name one of the
 * persona's signals, keywords or pains (or back the signals field) before
 * the rest, each group in the model's order; at most RESEARCH_EVIDENCE_MAX.
 */
import { RESEARCH_EVIDENCE_MAX, RESEARCH_SNIPPET_MAX_CHARACTERS } from "@ce/core/constants";
import type { ExtractionAnswer } from "./schema.ts";

export interface SourcePage {
  readonly number: number;
  readonly url: string;
  readonly title: string | null;
  /** The text of the stored page. */
  readonly text: string;
  readonly hash: string;
  readonly fetchedAt: number;
}

export interface KeptEvidence {
  readonly rank: number;
  readonly sourceUrl: string;
  readonly pageTitle: string | null;
  readonly snippet: string;
  readonly supports: string;
  readonly capturedAt: number;
  readonly pageHash: string;
}

/** Whitespace folded to single spaces, ends trimmed. */
export function folded(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

const QUOTES = /^["'“”‘’«»]+|["'“”‘’«»]+$/g;

/** The quote as it is checked: folded, without quotation marks around it. */
export function snippetOf(quote: string): string {
  return folded(folded(quote).replace(QUOTES, ""));
}

/** Whether `snippet` appears in the page's text. */
export function appearsIn(snippet: string, text: string): boolean {
  return snippet !== "" && folded(text).includes(snippet);
}

function relevant(snippet: string, supports: string, terms: readonly string[]): boolean {
  if (supports === "signals") return true;
  const lower = snippet.toLowerCase();
  return terms.some((term) => term.trim() !== "" && lower.includes(term.trim().toLowerCase()));
}

/**
 * Whether the pages show each rule that rules a company out (CR-178): shown
 * only with a quote that appears in the page it names, checked as evidence
 * is; null for one the pages do not show. A rule the model did not answer
 * is left out, so the scorer is not told its pages were checked for it.
 */
export function ruledOutBy(
  answer: Pick<ExtractionAnswer, "ruled_out">,
  pages: readonly SourcePage[],
  rules: readonly string[],
): { rule: string; quote: string | null }[] {
  return rules.flatMap((rule, at): { rule: string; quote: string | null }[] => {
    const answers = answer.ruled_out.filter((each) => each.rule === at + 1);
    if (answers.length === 0) return [];
    for (const { shown, page, quote } of answers) {
      const source = pages.find((each) => each.number === page);
      const snippet = snippetOf(quote ?? "");
      if (!shown || source === undefined || snippet.length > RESEARCH_SNIPPET_MAX_CHARACTERS)
        continue;
      if (appearsIn(snippet, source.text)) return [{ rule, quote: snippet }];
    }
    return [{ rule, quote: null }];
  });
}

/**
 * What the pages say about each thing a company must have (CR-185): yes or
 * no only with a quote that appears in the page it names, else null.
 */
export function mustHavesIn(
  answer: Pick<ExtractionAnswer, "must_have">,
  pages: readonly SourcePage[],
  rules: readonly string[],
): { rule: string; answer: boolean | null; quote: string | null }[] {
  return rules.map((rule, at) => {
    for (const { rule: number, answer: said, page, quote } of answer.must_have) {
      if (number !== at + 1 || said === "not_said") continue;
      const source = pages.find((each) => each.number === page);
      const snippet = snippetOf(quote ?? "");
      if (source === undefined || snippet.length > RESEARCH_SNIPPET_MAX_CHARACTERS) continue;
      if (appearsIn(snippet, source.text)) return { rule, answer: said === "yes", quote: snippet };
    }
    return { rule, answer: null, quote: null };
  });
}

/** The quotes that appear in their stored pages, ranked best first. */
export function verifiedEvidence(
  answer: Pick<ExtractionAnswer, "evidence">,
  pages: readonly SourcePage[],
  terms: readonly string[],
): KeptEvidence[] {
  const seen = new Set<string>();
  const kept: Omit<KeptEvidence, "rank">[] = [];
  for (const quote of answer.evidence) {
    const page = pages.find((each) => each.number === quote.page);
    const snippet = snippetOf(quote.quote);
    if (page === undefined || snippet.length > RESEARCH_SNIPPET_MAX_CHARACTERS) continue;
    if (seen.has(snippet) || !appearsIn(snippet, page.text)) continue;
    seen.add(snippet);
    kept.push({
      sourceUrl: page.url,
      pageTitle: page.title,
      snippet,
      supports: quote.supports,
      capturedAt: page.fetchedAt,
      pageHash: page.hash,
    });
  }
  const first = kept.filter((item) => relevant(item.snippet, item.supports, terms));
  const rest = kept.filter((item) => !relevant(item.snippet, item.supports, terms));
  return [...first, ...rest]
    .slice(0, RESEARCH_EVIDENCE_MAX)
    .map((item, at) => ({ ...item, rank: at + 1 }));
}
