/**
 * Reads CSV text (RFC 4180, as spreadsheets save it, and the messy files
 * people actually have): a byte order mark is dropped; the separator is a
 * comma, semicolon or tab, whichever the header row uses most outside
 * quotes; values may be quoted, with doubled quotes inside and line breaks;
 * lines end in CRLF, LF or CR; blank lines are skipped; short rows are
 * padded and every value is trimmed. The first row is the header.
 */
import { AppError } from "@ce/core/errors";
import { IMPORT_ERRORS } from "./errors.ts";

export interface CsvTable {
  readonly separator: string;
  readonly headers: readonly string[];
  /** Data rows, each as long as the header row (longer rows keep their extra values). */
  readonly rows: readonly (readonly string[])[];
}

const SEPARATORS = [",", ";", "\t"] as const;
const QUOTE = '"';

/** The separator the first line uses most outside quotes; a comma when it uses none. */
export function separatorOf(text: string): string {
  let quoted = false;
  const counts = new Map<string, number>();
  for (const character of text) {
    if (character === QUOTE) quoted = !quoted;
    else if (!quoted && (character === "\n" || character === "\r")) break;
    else if (!quoted && (SEPARATORS as readonly string[]).includes(character))
      counts.set(character, (counts.get(character) ?? 0) + 1);
  }
  let best: string = ",";
  for (const separator of SEPARATORS)
    if ((counts.get(separator) ?? 0) > (counts.get(best) ?? 0)) best = separator;
  return best;
}

/** Every record of the text, values untrimmed; refuses an unterminated quote. */
export function records(text: string, separator: string): string[][] {
  const out: string[][] = [];
  let record: string[] = [];
  let value = "";
  let quoted = false;
  let at = 0;
  const endValue = () => {
    record.push(value);
    value = "";
  };
  const endRecord = () => {
    endValue();
    out.push(record);
    record = [];
  };
  while (at < text.length) {
    const character = text.charAt(at);
    if (quoted) {
      if (character === QUOTE && text.charAt(at + 1) === QUOTE) {
        value += QUOTE;
        at += 2;
        continue;
      }
      if (character === QUOTE) quoted = false;
      else value += character;
    } else if (character === QUOTE && value.trim() === "") {
      quoted = true;
      value = "";
    } else if (character === separator) endValue();
    else if (character === "\r" || character === "\n") {
      endRecord();
      if (character === "\r" && text.charAt(at + 1) === "\n") at += 1;
    } else value += character;
    at += 1;
  }
  if (quoted)
    throw new AppError(IMPORT_ERRORS.csvUnreadable, { details: { reason: "open_quote" } });
  if (value !== "" || record.length > 0) endRecord();
  return out;
}

const isBlank = (record: readonly string[]) => record.every((value) => value.trim() === "");

/** The CSV as a header row and data rows; refuses a file without a header. */
export function parseCsv(input: string): CsvTable {
  const text = input.startsWith("﻿") ? input.slice(1) : input;
  const separator = separatorOf(text);
  const all = records(text, separator).filter((record) => !isBlank(record));
  const [header, ...data] = all;
  if (header === undefined)
    throw new AppError(IMPORT_ERRORS.csvUnreadable, { details: { reason: "no_header" } });
  const headers = header.map((value) => value.trim());
  const rows = data.map((record) => {
    const values = record.map((value) => value.trim());
    while (values.length < headers.length) values.push("");
    return values;
  });
  return { separator, headers, rows };
}
