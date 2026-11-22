/**
 * IMAP FETCH items (RFC 3501 section 6.4.5) the fake answers: UID, FLAGS,
 * INTERNALDATE, RFC822.SIZE, RFC822, RFC822.HEADER, RFC822.TEXT and
 * BODY[...] / BODY.PEEK[...] with the sections "", HEADER, TEXT and
 * HEADER.FIELDS (...). Bodies go out as literals; BODY[] without PEEK and
 * RFC822 mark the message \Seen.
 */
import { formatInternalDate } from "./imap-syntax.ts";
import type { ImapMessage } from "./state.ts";

const ITEM =
  /BODY(\.PEEK)?\[([^\]]*)\]|RFC822\.SIZE|RFC822\.HEADER|RFC822\.TEXT|RFC822|UID|FLAGS|INTERNALDATE/gi;
const MACROS: Record<string, string> = {
  ALL: "FLAGS INTERNALDATE RFC822.SIZE",
  FAST: "FLAGS INTERNALDATE RFC822.SIZE",
  FULL: "FLAGS INTERNALDATE RFC822.SIZE",
};

export interface FetchItem {
  readonly name: string;
  readonly section: string | null;
  readonly peek: boolean;
}

/** The items asked for, or null when the list holds something the fake does not answer. */
export function parseFetchItems(text: string): FetchItem[] | null {
  const expanded = MACROS[text.trim().toUpperCase()] ?? text;
  const items: FetchItem[] = [];
  const leftover = expanded.replace(
    ITEM,
    (match, peek: string | undefined, section: string | undefined) => {
      const upper = match.toUpperCase();
      items.push(
        section === undefined
          ? { name: upper, section: null, peek: false }
          : { name: "BODY", section: section.toUpperCase(), peek: peek !== undefined },
      );
      return "";
    },
  );
  return /^[\s()]*$/.test(leftover) && items.length > 0 ? items : null;
}

function headerEnd(raw: Uint8Array): number {
  for (let i = 0; i + 3 < raw.length; i += 1)
    if (raw[i] === 13 && raw[i + 1] === 10 && raw[i + 2] === 13 && raw[i + 3] === 10) return i + 4;
  return raw.length;
}

function headerFields(raw: Uint8Array, names: string[]): Uint8Array {
  const head = new TextDecoder().decode(raw.subarray(0, headerEnd(raw)));
  const wanted = names.map((name) => name.toLowerCase());
  const kept: string[] = [];
  let keeping = false;
  for (const line of head.split("\r\n")) {
    if (line === "") continue;
    if (/^[ \t]/.test(line)) {
      if (keeping) kept.push(line);
      continue;
    }
    keeping = wanted.includes(line.slice(0, line.indexOf(":")).trim().toLowerCase());
    if (keeping) kept.push(line);
  }
  return new TextEncoder().encode(`${kept.map((line) => `${line}\r\n`).join("")}\r\n`);
}

function sectionBytes(raw: Uint8Array, section: string): Uint8Array {
  if (section === "") return raw;
  if (section === "HEADER") return raw.subarray(0, headerEnd(raw));
  if (section === "TEXT") return raw.subarray(headerEnd(raw));
  const fields = /^HEADER\.FIELDS \(([^)]*)\)$/.exec(section);
  if (fields) return headerFields(raw, (fields[1] ?? "").split(/\s+/).filter(Boolean));
  return new Uint8Array();
}

const encoder = new TextEncoder();

/** One `* <seq> FETCH (...)` response line, literals included. */
export function fetchResponse(
  message: ImapMessage,
  seq: number,
  items: FetchItem[],
  byUid: boolean,
): Uint8Array {
  const parts: (string | Uint8Array)[] = [];
  const literal = (name: string, bytes: Uint8Array) =>
    parts.push(`${name} {${bytes.length}}\r\n`, bytes);
  const names = items.map((item) => item.name);
  if (byUid && !names.includes("UID")) parts.push(`UID ${message.uid}`);
  for (const item of items) {
    if (item.section === null && item.name === "RFC822") message.flags.add("\\Seen");
    if (item.section !== null && !item.peek && item.section === "") message.flags.add("\\Seen");
  }
  for (const item of items) {
    if (item.name === "UID") parts.push(`UID ${message.uid}`);
    else if (item.name === "FLAGS") parts.push(`FLAGS (${[...message.flags].join(" ")})`);
    else if (item.name === "INTERNALDATE")
      parts.push(`INTERNALDATE "${formatInternalDate(message.internalDate)}"`);
    else if (item.name === "RFC822.SIZE") parts.push(`RFC822.SIZE ${message.raw.length}`);
    else if (item.name === "RFC822") literal("RFC822", message.raw);
    else if (item.name === "RFC822.HEADER")
      literal("RFC822.HEADER", sectionBytes(message.raw, "HEADER"));
    else if (item.name === "RFC822.TEXT") literal("RFC822.TEXT", sectionBytes(message.raw, "TEXT"));
    else if (item.section !== null)
      literal(`BODY[${item.section}]`, sectionBytes(message.raw, item.section));
  }
  const chunks: Uint8Array[] = [encoder.encode(`* ${seq} FETCH (`)];
  parts.forEach((part, index) => {
    const previous = parts[index - 1];
    const separate = index > 0 && typeof part === "string" && typeof previous === "string";
    const afterLiteral = index > 0 && typeof part === "string" && typeof previous !== "string";
    chunks.push(
      typeof part === "string"
        ? encoder.encode(`${separate || afterLiteral ? " " : ""}${part}`)
        : part,
    );
  });
  chunks.push(encoder.encode(")\r\n"));
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
