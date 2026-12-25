/**
 * A task's answers as a person types them (CR-185): every kind of field is
 * edited as text and read back as the value the API takes. The API checks
 * them; here only what can be seen to be wrong is said at once.
 */
import type { Schemas } from "@ce/client";
import type { TaskField } from "../queries.ts";
import { tkw } from "./messages.ts";

type Value = Schemas.TaskValue;

const COLUMN = "|";
export const YES = "yes";
export const NO = "no";

const linesOf = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

/** The value as the text a person edits. */
export function textOf(field: TaskField, value: Value | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? YES : NO;
  if (!Array.isArray(value)) return String(value);
  return value
    .map((item) =>
      typeof item === "string"
        ? item
        : (field.options ?? []).map((column) => String(item[column] ?? "")).join(` ${COLUMN} `),
    )
    .join("\n");
}

function numberOf(text: string): number | null {
  const value = Number(text.replaceAll(",", ""));
  return Number.isFinite(value) ? value : null;
}

/** An empty cell is null, and a plain number stays one ("012" is text). */
function cellOf(text: string): string | number | null {
  if (text === "") return null;
  const value = Number(text);
  return String(value) === text && Number.isFinite(value) ? value : text;
}

/** The value a text stands for; null when it cannot be one of its kind. */
export function valueOf(field: TaskField, text: string): Value | null {
  const typed = text.trim();
  switch (field.kind) {
    case "number":
      return numberOf(typed);
    case "yes_no":
      return typed === YES;
    case "list":
      return linesOf(typed);
    case "table": {
      const columns = field.options ?? [];
      const rows = linesOf(typed).map((line) => line.split(COLUMN).map((cell) => cell.trim()));
      if (rows.some((cells) => cells.length !== columns.length)) return null;
      return rows.map((cells) =>
        Object.fromEntries(columns.map((column, at) => [column, cellOf(cells[at] ?? "")])),
      );
    }
    case "text":
    case "link":
    case "choice":
      return typed;
  }
}

const KIND_RULE: Partial<
  Readonly<Record<TaskField["kind"], "number" | "link" | "list" | "table">>
> = { number: "number", link: "link", list: "list", table: "table" };

/** What the field takes, in words: its help, its kind's form and the workspace's own checks. */
export function rulesOf(field: TaskField): string {
  const kind = KIND_RULE[field.kind];
  const listed = (words: readonly string[] | undefined) => (words ?? []).join(", ");
  return [
    field.help ?? "",
    kind === undefined ? "" : tkw(`rule.${kind}`, { columns: (field.options ?? []).join(" | ") }),
    field.maxWords === undefined ? "" : tkw("rule.maxWords", { count: field.maxWords }),
    listed(field.mustInclude) === ""
      ? ""
      : tkw("rule.mustInclude", { words: listed(field.mustInclude) }),
    listed(field.mustNotInclude) === ""
      ? ""
      : tkw("rule.mustNotInclude", { words: listed(field.mustNotInclude) }),
  ]
    .filter((part) => part !== "")
    .join(" ");
}
