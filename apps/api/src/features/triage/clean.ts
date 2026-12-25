/**
 * What the rules and an agent read of a reply (docs/REFERENCE.md, Triage step 2):
 * the newest text only. Quoted history is cut at the first quote header
 * (Gmail's "On ... wrote:", Outlook's "From: ... Sent:" block or "Original
 * Message" line, and their common translations) and every `>` line is
 * dropped; the signature is cut at its `-- ` line or a "Sent from my ..."
 * footer. Attachments are named, never read. Text longer than
 * TRIAGE_TEXT_MAX_CHARACTERS is cut.
 */
import { TRIAGE_TEXT_MAX_CHARACTERS } from "@ce/core/constants";

/** A line that starts the quoted history, on its own. */
const QUOTE_HEADERS: readonly RegExp[] = [
  /^on\s.+\bwrote:\s*$/i,
  /^-{2,}\s*original message\s*-{2,}\s*$/i,
  /^-{2,}\s*forwarded message\s*-{2,}\s*$/i,
  /^_{10,}\s*$/,
  /^le\s.+\ba écrit\s?:\s*$/i,
  /^am\s.+\bschrieb\s.*:\s*$/i,
  /^el\s.+\bescribió:\s*$/i,
  /^op\s.+\bschreef\s.*:\s*$/i,
  /^il\s.+\bha scritto:\s*$/i,
  /^em\s.+\bescreveu:\s*$/i,
];

/** Gmail wraps a long "On ... wrote:" line: its start, then "wrote:" on the next. */
const WRAPPED_QUOTE_START = /^on\s.+\d.*$/i;
const WRAPPED_QUOTE_END = /^.*\bwrote:\s*$/i;

/** Outlook's header block: "From:", then "Sent:", "Date:", "To:" or "Subject:" within a few lines. */
const OUTLOOK_FROM = /^\*?from:\*?\s/i;
const OUTLOOK_SENT = /^\*?(sent|date|to|cc|subject):\*?\s/i;
const OUTLOOK_BLOCK_LINES = 4;

const SIGNATURE_START: readonly RegExp[] = [
  /^--\s*$/,
  /^sent from my\s/i,
  /^get outlook for\s/i,
  /^sent from (outlook|mail|yahoo mail)\b/i,
];

function startsQuote(lines: readonly string[], at: number): boolean {
  const line = (lines[at] ?? "").trim();
  if (QUOTE_HEADERS.some((pattern) => pattern.test(line))) return true;
  const next = (lines[at + 1] ?? "").trim();
  if (WRAPPED_QUOTE_START.test(line) && !line.endsWith(".") && WRAPPED_QUOTE_END.test(next))
    return true;
  if (OUTLOOK_FROM.test(line))
    return lines
      .slice(at + 1, at + 1 + OUTLOOK_BLOCK_LINES)
      .some((later) => OUTLOOK_SENT.test(later.trim()));
  return false;
}

/** The lines before the quoted history, without `>` lines; with the signature unless `cutSignature`. */
function ownLines(text: string, cutSignature: boolean): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] ?? "";
    if (startsQuote(lines, at)) break;
    if (cutSignature && SIGNATURE_START.some((pattern) => pattern.test(line.trim()))) break;
    if (line.trimStart().startsWith(">")) continue;
    kept.push(line.trimEnd());
  }
  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The reply's own text: quoted history, quote marks and signature removed. */
export function cleanReply(text: string): string {
  return clip(ownLines(text, true));
}

/**
 * What the inbox shows of a message (CR-139): its own text without the
 * quoted history (the earlier messages are in the thread already), but with
 * its signature and at its full length, unlike what an agent reads.
 */
export function readableReply(text: string): string {
  return ownLines(text, false);
}

/** Text cut to TRIAGE_TEXT_MAX_CHARACTERS. */
export function clip(text: string): string {
  return text.length <= TRIAGE_TEXT_MAX_CHARACTERS
    ? text
    : `${text.slice(0, TRIAGE_TEXT_MAX_CHARACTERS).trimEnd()} [cut]`;
}

/** `text` without `pattern`, removed until none is left (a removal can join a new match). */
function removeAll(text: string, pattern: RegExp): string {
  let current = text;
  for (;;) {
    const next = current.replace(pattern, "");
    if (next === current) return current;
    current = next;
  }
}

/** Plain text from an HTML-only message: tags dropped, entities and breaks kept readable. */
export function textFromHtml(html: string): string {
  const breaks = removeAll(
    removeAll(html, /<(script|style|head)[^>]*>[\s\S]*?<\/\1\s*>/gi),
    /<blockquote[\s\S]*?<\/blockquote\s*>/gi,
  )
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n");
  return removeAll(breaks, /<[^>]*>/g)
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&");
}
