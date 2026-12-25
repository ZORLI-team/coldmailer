/**
 * Evidence (AC-F037-3): a quote counts only when it appears, word for word
 * (whitespace folded), in the text of the stored page it names. What is kept
 * carries the page's address, title, capture time and the SHA-256 of the
 * stored page, ranked best first.
 */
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
  /** What the words show, and when it happened (CR-189); left out for a plain quote. */
  readonly fact?: string | null;
  readonly happenedOn?: string | null;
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
