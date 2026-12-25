/**
 * Checking a task's answers against its form (CR-185), without reading any
 * page: every problem of every field at once, each with a code and what was
 * expected, in words an agent can act on. Quotes and links are checked by
 * the API, which can open pages.
 */
import {
  TASK_LIST_ITEMS_MAX,
  TASK_SENT_MAX_CHARACTERS,
  TASK_TABLE_MAX_CHARACTERS,
  TASK_VALUE_MAX_CHARACTERS,
} from "../constants/index.ts";
import type { TaskAnswer, TaskAnswerInput, TaskCell, TaskField, TaskValue } from "./form.ts";

export const TASK_FIELD_CODES = Object.freeze([
  "missing",
  "wrong_form",
  "too_long",
  "not_in_list",
  "source_missing",
  "quote_not_on_page",
  "link_does_not_open",
  "own_check_failed",
  "breaks_rule",
  "unknown_field",
] as const);
export type TaskFieldCode = (typeof TASK_FIELD_CODES)[number];

export interface TaskFieldProblem {
  readonly name: string;
  readonly code: TaskFieldCode;
  /** What was sent, cut short; null when nothing was. */
  readonly sent: string | null;
  readonly expected: string;
}

export type CheckedAnswer =
  | { readonly ok: true; readonly answer: TaskAnswer }
  | { readonly ok: false; readonly problem: TaskFieldProblem };

type Parsed =
  { readonly value: TaskValue } | { readonly code: TaskFieldCode; readonly expected: string };

export function sentText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > TASK_SENT_MAX_CHARACTERS
    ? `${text.slice(0, TASK_SENT_MAX_CHARACTERS)}…`
    : text;
}

const wrong = (expected: string): Parsed => ({ code: "wrong_form", expected });
const tooLong = (expected: string): Parsed => ({ code: "too_long", expected });

/**
 * A list or a table sent as JSON text is read as what it says, and a single
 * row as a table of one: some AI apps send them so (CR-189).
 */
function unwrapped(value: unknown, kind: TaskField["kind"]): unknown {
  if (kind !== "list" && kind !== "table") return value;
  let read = value;
  if (typeof value === "string" && /^\s*[[{]/.test(value))
    try {
      read = JSON.parse(value) as unknown;
    } catch {
      // Not JSON after all: judged as the text it is.
      return value;
    }
  const isRow = typeof read === "object" && read !== null && !Array.isArray(read);
  return kind === "table" && isRow ? [read] : read;
}

/** What an app sends for a field it has nothing for. */
const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

/** Words of the example result left where an answer belongs, such as `<fact>` (CR-189). */
const PLACEHOLDER = /^<[^<>]+>$/;

function hasPlaceholder(value: unknown): boolean {
  if (typeof value === "string") return PLACEHOLDER.test(value.trim());
  if (Array.isArray(value)) return value.some(hasPlaceholder);
  return typeof value === "object" && value !== null && Object.values(value).some(hasPlaceholder);
}

function textOf(value: unknown): Parsed {
  if (typeof value !== "string" || value.trim() === "") return wrong("Text");
  if (value.length > TASK_VALUE_MAX_CHARACTERS)
    return tooLong(`At most ${String(TASK_VALUE_MAX_CHARACTERS)} characters`);
  return { value: value.trim() };
}

function linkOf(value: unknown): Parsed {
  const expected = "A full address that starts with https://";
  if (typeof value !== "string") return wrong(expected);
  const url = URL.canParse(value.trim()) ? new URL(value.trim()) : null;
  if (url?.protocol !== "https:" || url.username !== "" || url.password !== "")
    return wrong(expected);
  return { value: url.href };
}

function listOf(value: unknown): Parsed {
  if (!Array.isArray(value) || value.length === 0) return wrong("A list of texts");
  if (value.length > TASK_LIST_ITEMS_MAX)
    return tooLong(`At most ${String(TASK_LIST_ITEMS_MAX)} items`);
  const items: string[] = [];
  for (const each of value as unknown[]) {
    const item = textOf(each);
    if (!("value" in item)) return item.code === "too_long" ? item : wrong("A list of texts");
    items.push(item.value as string);
  }
  return { value: items };
}

const isCell = (value: unknown): value is TaskCell =>
  value === null || typeof value === "number" || typeof value === "string";

function tableOf(value: unknown, columns: readonly string[]): Parsed {
  const form = wrong(`A list of rows, each an object with these columns: ${columns.join(", ")}`);
  if (!Array.isArray(value) || value.length === 0) return form;
  if (value.length > TASK_LIST_ITEMS_MAX)
    return tooLong(`At most ${String(TASK_LIST_ITEMS_MAX)} rows`);
  const rows: Record<string, TaskCell>[] = [];
  for (const row of value as unknown[]) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) return form;
    // Yes and no in a cell are kept as words: a table holds text and numbers.
    const cells = Object.entries(row).map(([name, cell]): [string, unknown] => [
      name,
      typeof cell === "boolean" ? String(cell) : cell,
    ]);
    const unknown = cells.filter(([name]) => !columns.includes(name)).map(([name]) => name);
    if (unknown.length > 0)
      return wrong(`Only these columns: ${columns.join(", ")}; leave out ${unknown.join(", ")}`);
    if (cells.some(([, cell]) => !isCell(cell))) return form;
    const given = new Map(cells as [string, TaskCell][]);
    rows.push(Object.fromEntries(columns.map((name) => [name, given.get(name) ?? null])));
  }
  if (JSON.stringify(rows).length > TASK_TABLE_MAX_CHARACTERS)
    return tooLong(`At most ${String(TASK_TABLE_MAX_CHARACTERS)} characters in all`);
  return { value: rows };
}

function choiceOf(value: unknown, options: readonly string[]): Parsed {
  const wanted = typeof value === "string" ? value.trim().toLowerCase() : null;
  const found = options.find((option) => option.toLowerCase() === wanted);
  return found === undefined
    ? { code: "not_in_list", expected: `One of: ${options.join(", ")}` }
    : { value: found };
}

function parsed(field: TaskField, value: unknown): Parsed {
  switch (field.kind) {
    case "text":
      return textOf(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? { value } : wrong("A number");
    case "link":
      return linkOf(value);
    case "choice":
      return choiceOf(value, field.options ?? []);
    case "yes_no":
      return typeof value === "boolean" ? { value } : wrong("true or false");
    case "list":
      return listOf(value);
    case "table":
      return tableOf(value, field.options ?? []);
  }
}

/** The workspace's own checks on the field's words; null when they pass. */
function ownProblem(
  field: TaskField,
  value: TaskValue,
): { code: TaskFieldCode; expected: string } | null {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const words = text.split(/\s+/).filter((word) => word !== "").length;
  if (field.maxWords !== undefined && words > field.maxWords)
    return {
      code: "too_long",
      expected: `At most ${String(field.maxWords)} words; this has ${String(words)}`,
    };
  const lower = text.toLowerCase();
  const absent = (field.mustInclude ?? []).filter((word) => !lower.includes(word.toLowerCase()));
  if (absent.length > 0)
    return { code: "own_check_failed", expected: `It must mention: ${absent.join(", ")}` };
  const barred = (field.mustNotInclude ?? []).filter((word) => lower.includes(word.toLowerCase()));
  if (barred.length > 0)
    return { code: "own_check_failed", expected: `It must not mention: ${barred.join(", ")}` };
  return null;
}

const NOT_FOUND: TaskAnswer = { value: null, sourceUrl: null, quote: null, checked: null };

/** One answer against its field. `sourced` false leaves out the source: a person's own answer. */
export function checkAnswer(
  field: TaskField,
  input: TaskAnswerInput,
  { sourced = true }: { sourced?: boolean } = {},
): CheckedAnswer {
  const { name } = field;
  const refuse = (code: TaskFieldCode, expected: string, sent: unknown): CheckedAnswer => ({
    ok: false,
    problem: { name, code, sent: sentText(sent), expected },
  });
  if (input.not_found === true)
    return field.required
      ? refuse("missing", "This field is required; if it cannot be found, give the task back", null)
      : { ok: true, answer: NOT_FOUND };
  const value = unwrapped(input.value, field.kind);
  // An optional field sent empty is one the agent has nothing for (CR-189).
  if (input.value !== undefined && !field.required && isEmpty(value))
    return { ok: true, answer: NOT_FOUND };
  if (value === undefined || value === null)
    return refuse("missing", "A value, or not_found: true", null);
  if (hasPlaceholder(value) || hasPlaceholder(input.quote))
    return refuse(
      "wrong_form",
      "Your own answer in place of each placeholder between < and >",
      value,
    );
  const result = parsed(field, value);
  if (!("value" in result)) return refuse(result.code, result.expected, input.value);
  const own = ownProblem(field, result.value);
  if (own !== null) return refuse(own.code, own.expected, input.value);
  const quote = input.quote?.trim() ?? "";
  const source = linkOf(input.source_url);
  const sourceUrl = "value" in source ? (source.value as string) : null;
  if (field.source && sourced && (sourceUrl === null || quote === ""))
    return refuse(
      "source_missing",
      "source_url, the https:// address of the page, and quote, words copied exactly from it",
      input.source_url ?? null,
    );
  if (quote.length > TASK_VALUE_MAX_CHARACTERS)
    return refuse(
      "too_long",
      `A quote of at most ${String(TASK_VALUE_MAX_CHARACTERS)} characters`,
      quote,
    );
  return {
    ok: true,
    answer: { value: result.value, sourceUrl, quote: quote === "" ? null : quote, checked: null },
  };
}

/** Straight quotes and dashes, one space, lower case: how a quote and its page are compared. */
function plain(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Whether `quote` is on the page, whatever its case, spacing and kind of quotation marks. */
export function quoteIsOn(pageWords: string, quote: string): boolean {
  const wanted = plain(quote);
  return wanted !== "" && plain(pageWords).includes(wanted);
}
