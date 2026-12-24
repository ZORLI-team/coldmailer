/**
 * Own site signals (CR-180): signals a workspace defines for its own
 * product, found in the same stored pages as the catalog's. Each looks for
 * words (whole words or phrases of the page's visible text, in any case) or
 * addresses (domains the page links to or loads from); any one of them
 * matching is a hit. They are the workspace's data, never code: no patterns
 * are taken from people, since a bad one can stall a run.
 *
 * An own signal is stored under its generated id, which no catalog code can
 * equal, with the version of what it looked for. Editing its words or
 * addresses makes a new version, which no company is checked for yet.
 */
import { RESEARCH_SNIPPET_MAX_CHARACTERS } from "../constants/index.ts";
import { isId } from "../ids/index.ts";
import { quoteAround, type SignalPage, type SignalSource } from "./detect.ts";

/** What an own signal looks for. */
export interface OwnSignalTerms {
  readonly words: readonly string[];
  /** Domains, as `signalDomainOf` answers them. */
  readonly addresses: readonly string[];
}

export interface OwnSignal extends OwnSignalTerms {
  /** An `sgn_` id: the `code` its observations are stored under. */
  readonly id: string;
  /** 1, then one more for each change to what it looks for. */
  readonly version: number;
  readonly name: string;
  /** Whether its owner lets a first email cite it. */
  readonly inFirstEmails: boolean;
}

/** A page with its visible text, which the caller extracts as it does for evidence. */
export interface OwnSignalPage extends SignalPage {
  readonly text: string;
}

export interface OwnSignalObservation {
  readonly signal: OwnSignal;
  readonly present: boolean;
  readonly source: SignalSource | null;
}

/** Whether `code` is an own signal's id rather than a catalog code. */
export function isOwnSignalId(code: string): boolean {
  return isId(code, "sgn");
}

/** What an own signal says when its words were looked for and not found. */
export function ownSignalAbsent(name: string): string {
  return `"${name}" not seen`;
}

const LABEL = String.raw`[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}-]{0,61}[\p{L}\p{N}\p{M}])?`;
const DOMAIN = new RegExp(String.raw`^(?:${LABEL}\.)+(?!\d+$)${LABEL}$`, "u");

/**
 * The domain a person typed or pasted (`https://www.Example.com/` is
 * `example.com`), or null for anything else: one with a path, a port or an
 * account would look for less than it says.
 */
export function signalDomainOf(typed: string): string | null {
  const host = typed
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:)?\/\//, "")
    .replace(/\/$/, "")
    .replace(/^www\./, "");
  return DOMAIN.test(host) ? host : null;
}

const LETTER = String.raw`[\p{L}\p{M}\p{N}]`;
/** Scripts written without spaces between words, where a word has no edge to look for. */
const UNSPACED = String.raw`[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]`;
const UNSPACED_START = new RegExp(`^${UNSPACED}`, "u");
const UNSPACED_END = new RegExp(`${UNSPACED}$`, "u");

function wordPattern(word: string): string {
  const body = word
    .replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`)
    .replace(/['’]/g, "['’]")
    .replace(/\s+/g, String.raw`\s+`);
  const before = UNSPACED_START.test(word) ? "" : `(?<!${LETTER})`;
  const after = UNSPACED_END.test(word) ? "" : `(?!${LETTER})`;
  return `${before}${body}${after}`;
}

const fold = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The line around `[start, end)` of a page's text, or as many whole words of it as fit. */
function textAround(text: string, start: number, end: number): string {
  const max = RESEARCH_SNIPPET_MAX_CHARACTERS;
  const from = text.lastIndexOf("\n", start) + 1;
  const next = text.indexOf("\n", end);
  const to = next === -1 ? text.length : next;
  if (to - from <= max) return fold(text.slice(from, to));
  const room = Math.max(0, max - (end - start));
  let left = Math.max(from, start - Math.floor(room / 2));
  let right = Math.min(to, left + max);
  if (left > from) {
    const space = text.indexOf(" ", left);
    if (space !== -1 && space < start) left = space;
  }
  if (right < to) {
    const space = text.lastIndexOf(" ", right);
    if (space >= end) right = space;
  }
  return fold(text.slice(left, right));
}

interface Linked {
  readonly host: string;
  readonly start: number;
  readonly end: number;
}

const LINK =
  /\b(?:href|src|srcset|action)\s{0,4}=\s{0,4}["']?\s{0,4}(?:https?:)?\/\/([^\s"'<>/?#:\\]+)/gi;

/** The page's HTML with its comments blanked, every character left in its place. */
function withoutComments(html: string): string {
  let kept = "";
  let at = 0;
  for (;;) {
    const open = html.indexOf("<!--", at);
    const close = open === -1 ? -1 : html.indexOf("-->", open);
    if (close === -1) return kept + html.slice(at);
    const end = close + "-->".length;
    kept += html.slice(at, open) + " ".repeat(end - open);
    at = end;
  }
}

/** Every domain the page links to or loads from, in order. */
function linkedHosts(html: string): Linked[] {
  return [...withoutComments(html).matchAll(LINK)].flatMap((match) => {
    const host = signalDomainOf(match[1] ?? "");
    return host === null ? [] : [{ host, start: match.index, end: match.index + match[0].length }];
  });
}

const isAt = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Each own signal over `pages`, present or absent, with the first match's exact words. */
export function detectOwnSignals(
  signals: readonly OwnSignal[],
  pages: readonly OwnSignalPage[],
): OwnSignalObservation[] {
  if (signals.length === 0) return [];
  const read = pages.map((page) => ({ page, links: linkedHosts(page.html) }));
  return signals.map((signal) => {
    const words =
      signal.words.length === 0 ? null : new RegExp(signal.words.map(wordPattern).join("|"), "iu");
    for (const { page, links } of read) {
      const word = words?.exec(page.text) ?? null;
      const link = links.find(({ host }) => signal.addresses.some((each) => isAt(host, each)));
      if (word === null && link === undefined) continue;
      const quote =
        word !== null
          ? textAround(page.text, word.index, word.index + word[0].length)
          : quoteAround(page.html, link?.start ?? 0, link?.end ?? 0);
      const { url, title, hash, fetchedAt } = page;
      return { signal, present: true, source: { url, title, quote, hash, fetchedAt } };
    }
    return { signal, present: false, source: null };
  });
}
