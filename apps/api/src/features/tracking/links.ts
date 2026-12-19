/**
 * The rewrite of an email's links and the open image (AC-F046-1,
 * AC-F046-2), as pure functions over the text and HTML parts. Every http or
 * https link the text shows, and every `href` of the HTML part, gets a
 * position (the same URL keeps one position across both parts) unless it
 * is untracked; the caller stores each position's destination and gives the
 * tracking URL that replaces it. The open image goes only into an HTML
 * part; a plain-text email never carries one.
 */
import { TRACKED_URL_MAX_CHARACTERS } from "@ce/core/constants";

export interface FoundLink {
  readonly position: number;
  readonly url: string;
}

/**
 * A URL in plain text: up to whitespace, straight or curly quotes, angle
 * brackets, guillemets or an en or em dash, none of which a URL holds
 * unencoded (CR-139).
 */
const TEXT_URL = /\bhttps?:\/\/[^\s<>"'`\u2018\u2019\u201C\u201D\u00AB\u00BB\u2013\u2014]+/gi;
/** An `href` of the HTML part, quoted either way. */
const HREF = /(\bhref\s*=\s*)(["'])(https?:\/\/[^"'\s<>]+)\2/gi;
/** Sentence punctuation that ends a URL written in text rather than belonging to it. */
const TRAILING = /[.,;:!?]+$/;

/** A text URL without the punctuation (or an unmatched closing bracket) after it. */
function trimmed(url: string): string {
  let text = url.replace(TRAILING, "");
  while (text.endsWith(")") && (text.match(/\(/g)?.length ?? 0) < (text.match(/\)/g)?.length ?? 0))
    text = text.slice(0, -1).replace(TRAILING, "");
  return text;
}

function isWebUrl(url: string): boolean {
  if (url.length > TRACKED_URL_MAX_CHARACTERS) return false;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname !== "";
  } catch {
    // Not a URL after all: left as written.
    return false;
  }
}

/** Whether `url` is on the untracked list: an exact URL, or a prefix written with a final `*`. */
export function isUntracked(url: string, untracked: readonly string[]): boolean {
  return untracked.some((entry) =>
    entry.endsWith("*") ? url.startsWith(entry.slice(0, -1)) : url === entry,
  );
}

export interface RewriteInput {
  readonly text: string;
  readonly html: string | null;
  /** Links never rewritten (the controls' untracked links). */
  readonly untracked: readonly string[];
  /** The host links are rewritten to; its own links are left alone. */
  readonly trackingHost: string;
}

export interface Rewritten {
  readonly text: string;
  readonly html: string | null;
  readonly links: readonly FoundLink[];
}

/** Rewrites every trackable link through `urlFor(position)`. */
export function rewriteLinks(input: RewriteInput, urlFor: (position: number) => string): Rewritten {
  const positions = new Map<string, number>();
  const trackable = (url: string): boolean =>
    isWebUrl(url) &&
    new URL(url).hostname.toLowerCase() !== input.trackingHost &&
    !isUntracked(url, input.untracked);
  const positionOf = (url: string): number => {
    const known = positions.get(url);
    if (known !== undefined) return known;
    const next = positions.size + 1;
    positions.set(url, next);
    return next;
  };
  const text = input.text.replace(TEXT_URL, (match) => {
    const url = trimmed(match);
    if (!trackable(url)) return match;
    return urlFor(positionOf(url)) + match.slice(url.length);
  });
  const html =
    input.html === null
      ? null
      : input.html.replace(HREF, (match, prefix: string, quote: string, raw: string) => {
          const url = raw.replace(/&amp;/g, "&");
          if (!trackable(url)) return match;
          return `${prefix}${quote}${urlFor(positionOf(url))}${quote}`;
        });
  const links = [...positions].map(([url, position]) => ({ position, url }));
  return { text, html, links };
}

/** The HTML part with the open image added before `</body>`, or at its end. */
export function withOpenImage(html: string, imageUrl: string): string {
  const image = `<img src="${imageUrl}" width="1" height="1" alt="" style="border:0">`;
  const close = html.search(/<\/body\s*>/i);
  return close === -1 ? `${html}${image}` : `${html.slice(0, close)}${image}${html.slice(close)}`;
}
