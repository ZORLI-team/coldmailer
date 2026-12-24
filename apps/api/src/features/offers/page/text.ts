/**
 * A product page's words for the offer agent: its title, its description
 * and its visible text, with scripts, styles, markup and comments removed,
 * the common entities decoded and the whitespace folded, cut to
 * OFFER_PAGE_TEXT_MAX_CHARACTERS. The text stays untrusted: it is quoted
 * to the model, never followed.
 */
import { OFFER_PAGE_TEXT_MAX_CHARACTERS } from "@ce/core/constants";

export interface PageText {
  readonly title: string | null;
  readonly description: string | null;
  readonly text: string;
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
const HEX = 16;
const DECIMAL = 10;

const LAST_CODE_POINT = 0x10ffff;
const REPLACEMENT = "\uFFFD";

/** A numeric entity's character; one past Unicode (`&#99999999;`) is U+FFFD, never a crash (CR-139). */
function character(code: number): string {
  return Number.isInteger(code) && code > 0 && code <= LAST_CODE_POINT
    ? String.fromCodePoint(code)
    : REPLACEMENT;
}

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X"))
      return character(Number.parseInt(name.slice(2), HEX));
    if (name.startsWith("#")) return character(Number.parseInt(name.slice(1), DECIMAL));
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function folded(text: string): string {
  return decode(text)
    .replace(/[ \t\f\v\r]+/g, " ")
    .replace(/ ?\n[\s]*/g, "\n")
    .trim();
}

function metaDescription(html: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!/\bname\s*=\s*["']?description["']?/i.test(tag)) continue;
    const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
    const value = content?.[1] ?? content?.[2] ?? "";
    return value.trim() === "" ? null : folded(value);
  }
  return null;
}

/** All of a page's visible text, a line per block, uncut: what own site signals search (CR-180). */
export function visibleText(html: string): string {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ");
  return folded(body);
}

export function pageText(html: string): PageText {
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  return {
    title: folded(title) === "" ? null : folded(title),
    description: metaDescription(html),
    text: visibleText(html).slice(0, OFFER_PAGE_TEXT_MAX_CHARACTERS),
  };
}
