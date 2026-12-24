/**
 * A task type while it is being written (CR-185): numbers as they are
 * typed, and a key for each field that stays while fields move. `readDraft`
 * gives the content the API takes, or null while something is missing.
 */
import {
  TASK_HOLD_MAX_MINUTES,
  TASK_HOLD_MINUTES,
  TASK_LABEL_MAX_CHARACTERS,
} from "@ce/core/constants";
import type { Schemas } from "@ce/client";

export type TypeContent = Schemas.CreateTaskType;
export type TypeField = TypeContent["fields"][number];

export interface FieldDraft {
  readonly key: string;
  /** What agents call it; empty until saved, then it never changes, as answers are kept by it. */
  readonly name: string;
  readonly label: string;
  readonly kind: TypeField["kind"];
  readonly required: boolean;
  readonly source: boolean;
  readonly help: string;
  readonly options: readonly string[];
  readonly maxWords: string;
  readonly mustInclude: readonly string[];
  readonly mustNotInclude: readonly string[];
}

export interface TypeDraft extends Omit<TypeContent, "fields" | "holdMinutes"> {
  readonly holdMinutes: string;
  readonly fields: readonly FieldDraft[];
}

let made = 0;

export function newField(): FieldDraft {
  made += 1;
  return {
    key: `new-${String(made)}`,
    name: "",
    label: "",
    kind: "text",
    required: true,
    source: false,
    help: "",
    options: [],
    maxWords: "",
    mustInclude: [],
    mustNotInclude: [],
  };
}

export function draftOf(type: TypeContent | null): TypeDraft {
  if (type === null)
    return {
      name: "",
      description: "",
      guide: "",
      tools: [],
      approval: "always",
      priority: "normal",
      paid: false,
      small: false,
      holdMinutes: String(TASK_HOLD_MINUTES),
      fields: [newField()],
    };
  const { name, description, guide, tools, approval, priority, paid, small } = type;
  return {
    ...{ name, description, guide, tools, approval, priority, paid, small },
    holdMinutes: String(type.holdMinutes),
    fields: type.fields.map((field) => ({
      ...newField(),
      ...field,
      key: field.name,
      maxWords: field.maxWords === undefined ? "" : String(field.maxWords),
    })),
  };
}

export const takesOptions = (kind: TypeField["kind"]): boolean =>
  kind === "choice" || kind === "table";

/** The kinds whose words can be counted and looked for. */
export const takesWords = (kind: TypeField["kind"]): boolean => kind === "text" || kind === "list";

export function wholeNumber(text: string, most: number): number | null {
  const value = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(value) && value >= 1 && value <= most
    ? value
    : null;
}

/** `Team size` as `team_size`, with a number after it when that name is used. */
function nameFor(label: string, used: ReadonlySet<string>): string {
  const plain = label
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+|_+$/g, "")
    // Room for the number.
    .slice(0, TASK_LABEL_MAX_CHARACTERS / 2);
  const base = plain === "" ? "field" : plain;
  let name = base;
  for (let count = 2; used.has(name); count += 1) name = `${base}_${String(count)}`;
  return name;
}

export function fieldReady(field: FieldDraft): boolean {
  return (
    field.label.trim() !== "" &&
    (!takesOptions(field.kind) || field.options.length > 0) &&
    (field.maxWords.trim() === "" || wholeNumber(field.maxWords, Infinity) !== null)
  );
}

function fieldOf(draft: FieldDraft, used: Set<string>): TypeField {
  const { kind, required, source } = draft;
  const name = draft.name === "" ? nameFor(draft.label, used) : draft.name;
  used.add(name);
  const words = takesWords(kind);
  const listed = (items: readonly string[]) => (words && items.length > 0 ? [...items] : undefined);
  return {
    ...{ name, label: draft.label.trim(), kind, required, source },
    help: draft.help.trim() === "" ? undefined : draft.help.trim(),
    options: takesOptions(kind) ? [...draft.options] : undefined,
    maxWords: words ? (wholeNumber(draft.maxWords, Infinity) ?? undefined) : undefined,
    mustInclude: listed(draft.mustInclude),
    mustNotInclude: listed(draft.mustNotInclude),
  };
}

export function readDraft(draft: TypeDraft): TypeContent | null {
  const holdMinutes = wholeNumber(draft.holdMinutes, TASK_HOLD_MAX_MINUTES);
  const name = draft.name.trim();
  const guide = draft.guide.trim();
  if (holdMinutes === null || name === "" || guide === "") return null;
  if (draft.fields.length === 0 || !draft.fields.every(fieldReady)) return null;
  const used = new Set(draft.fields.map((field) => field.name));
  return {
    ...draft,
    ...{ name, guide, holdMinutes, description: draft.description.trim() },
    fields: draft.fields.map((field) => fieldOf(field, used)),
  };
}
