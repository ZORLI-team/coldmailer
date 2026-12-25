import { MINUTES_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";
/**
 * The IMAP4rev1 syntax the client needs (RFC 3501): quoting what it sends,
 * and reading what servers answer into tokens (atoms, quoted strings,
 * literals, parenthesised lists, NIL), plus INTERNALDATE.
 */

export type ImapToken =
  | { readonly t: "atom"; readonly v: string }
  | { readonly t: "str"; readonly v: string }
  | { readonly t: "lit"; readonly v: Uint8Array }
  | { readonly t: "list"; readonly v: ImapToken[] };

/** Where a literal sat in a response line: this marker, then the literal's index, then a space. */
export const LITERAL_MARK = "\uE000";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const QUOTABLE = /^[\x20-\x7e]*$/;

/** True when `text` can be sent as a quoted string; otherwise it goes as a literal. */
export function isQuotable(text: string): boolean {
  return QUOTABLE.test(text);
}

/** A quoted IMAP string. */
export function quote(text: string): string {
  return `"${text.replace(/(["\\])/g, "\\$1")}"`;
}

/** Splits response text (literals replaced by markers) into tokens. */
export function tokenize(text: string, literals: readonly Uint8Array[]): ImapToken[] {
  const stack: ImapToken[][] = [[]];
  const top = () => stack[stack.length - 1] ?? [];
  let i = 0;
  while (i < text.length) {
    const char = text[i] ?? "";
    if (char === " ") i += 1;
    else if (char === "(") {
      const list: ImapToken[] = [];
      top().push({ t: "list", v: list });
      stack.push(list);
      i += 1;
    } else if (char === ")") {
      if (stack.length > 1) stack.pop();
      i += 1;
    } else if (char === '"') {
      let value = "";
      i += 1;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\") i += 1;
        value += text[i] ?? "";
        i += 1;
      }
      top().push({ t: "str", v: value });
      i += 1;
    } else if (char === LITERAL_MARK) {
      const digits = /^\d+/.exec(text.slice(i + 1))?.[0] ?? "";
      top().push({ t: "lit", v: literals[Number(digits)] ?? new Uint8Array() });
      i += 1 + digits.length;
    } else {
      // An atom runs to a space or a parenthesis, except inside a section's brackets: BODY[HEADER.FIELDS (A B)].
      let end = i;
      let depth = 0;
      while (end < text.length) {
        const c = text[end] ?? "";
        if (c === "[") depth += 1;
        else if (c === "]") depth -= 1;
        else if (depth === 0 && (c === " " || c === "(" || c === ")" || c === '"')) break;
        end += 1;
      }
      top().push({ t: "atom", v: text.slice(i, Math.max(end, i + 1)) });
      i = Math.max(end, i + 1);
    }
  }
  return stack[0] ?? [];
}

/** The text of an atom, string or literal; null for a list, NIL or nothing. */
export function textOf(token: ImapToken | undefined): string | null {
  if (!token || token.t === "list") return null;
  if (token.t === "atom" && token.v.toUpperCase() === "NIL") return null;
  return token.t === "lit" ? new TextDecoder().decode(token.v) : token.v;
}

/** The bytes of a literal or string token. */
export function bytesOf(token: ImapToken | undefined): Uint8Array | null {
  if (!token) return null;
  if (token.t === "lit") return token.v;
  if (token.t === "str") return new TextEncoder().encode(token.v);
  return null;
}

/** A positive integer atom, or null. */
export function numberOf(token: ImapToken | undefined): number | null {
  const text = token?.t === "atom" ? token.v : null;
  return text !== null && /^\d+$/.test(text) ? Number(text) : null;
}

/** INTERNALDATE (`16-Nov-2026 09:30:00 +0000`) in milliseconds since the epoch, or null. */
export function parseInternalDate(text: string): number | null {
  const match =
    /^\s?(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(text);
  if (!match) return null;
  const [, day, monthName, year, hours, minutes, seconds, sign, zoneHours, zoneMinutes] = match;
  const month = MONTHS.findIndex((name) => name.toLowerCase() === monthName?.toLowerCase());
  if (month < 0) return null;
  const local = Date.UTC(
    Number(year),
    month,
    Number(day),
    Number(hours),
    Number(minutes),
    Number(seconds),
  );
  const offset = (Number(zoneHours) * MINUTES_PER_HOUR + Number(zoneMinutes)) * MS_PER_MINUTE;
  return sign === "+" ? local - offset : local + offset;
}

/** A UID set for a sorted list of UIDs: `3:5,9`. */
export function uidSet(uids: readonly number[]): string {
  const ranges: string[] = [];
  let start: number | null = null;
  let previous: number | null = null;
  for (const uid of [...uids].sort((a, b) => a - b)) {
    if (start !== null && previous !== null && uid === previous + 1) {
      previous = uid;
      continue;
    }
    if (start !== null && previous !== null)
      ranges.push(start === previous ? String(start) : `${String(start)}:${String(previous)}`);
    start = uid;
    previous = uid;
  }
  if (start !== null && previous !== null)
    ranges.push(start === previous ? String(start) : `${String(start)}:${String(previous)}`);
  return ranges.join(",");
}
