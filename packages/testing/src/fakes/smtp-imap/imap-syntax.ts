/**
 * IMAP4rev1 syntax the fake server needs (RFC 3501): tokens (atoms, quoted
 * strings, literals, parenthesised lists), sequence sets with `*`, and the
 * date formats.
 */

export type Token =
  | { readonly t: "atom"; readonly v: string }
  | { readonly t: "str"; readonly v: string }
  | { readonly t: "lit"; readonly v: Uint8Array }
  | { readonly t: "list"; readonly v: Token[] };

/** Marks where a literal sat in the command text: the marker, then the literal's index. */
export const LITERAL_MARK = "\uE000";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Splits command text (literals already replaced by markers) into tokens. */
export function tokenize(text: string, literals: readonly Uint8Array[]): Token[] {
  const stack: Token[][] = [[]];
  let i = 0;
  const top = () => stack[stack.length - 1] ?? [];
  while (i < text.length) {
    const char = text[i] ?? "";
    if (char === " ") i += 1;
    else if (char === "(") {
      const list: Token[] = [];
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
      const digits = /^\d+/.exec(text.slice(i + 1))?.[0] ?? "0";
      top().push({ t: "lit", v: literals[Number(digits)] ?? new Uint8Array() });
      i += 1 + digits.length;
    } else {
      const atom = /^[^ ()"\uE000]+/.exec(text.slice(i))?.[0] ?? char;
      top().push({ t: "atom", v: atom });
      i += atom.length;
    }
  }
  return stack[0] ?? [];
}

/** The text of an atom, string or literal token; null for a list or nothing. */
export function textOf(token: Token | undefined): string | null {
  if (!token || token.t === "list") return null;
  return token.t === "lit" ? new TextDecoder().decode(token.v) : token.v;
}

/** True when `n` is in the sequence set (`1:4,7,9:*`), `*` standing for `max`. */
export function inSet(set: string, n: number, max: number): boolean {
  if (max === 0) return false;
  return set.split(",").some((part) => {
    const [from = "", to = from] = part.split(":");
    const a = from === "*" ? max : Number(from);
    const b = to === "*" ? max : Number(to);
    if (!Number.isInteger(a) || !Number.isInteger(b)) return false;
    return n >= Math.min(a, b) && n <= Math.max(a, b);
  });
}

export function isSequenceSet(text: string): boolean {
  return /^(\d+|\*)(:(\d+|\*))?(,(\d+|\*)(:(\d+|\*))?)*$/.test(text);
}

/** INTERNALDATE: `16-Nov-2026 09:30:00 +0000`. */
export function formatInternalDate(ms: number): string {
  const d = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  return `${pad(d.getUTCDate())}-${MONTHS[d.getUTCMonth()] ?? ""}-${d.getUTCFullYear()} ${time} +0000`;
}

/** A SEARCH date (`16-Nov-2026`) as the start of that day in UTC, or null. */
export function parseSearchDate(text: string): number | null {
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(text);
  if (!match) return null;
  const month = MONTHS.findIndex((name) => name.toLowerCase() === match[2]?.toLowerCase());
  return month < 0 ? null : Date.UTC(Number(match[3]), month, Number(match[1]));
}

/** A quoted IMAP string. */
export function quote(text: string): string {
  return `"${text.replace(/(["\\])/g, "\\$1")}"`;
}
