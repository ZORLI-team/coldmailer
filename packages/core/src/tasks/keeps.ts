/**
 * What a goal asks research to keep (CR-255), such as the exact address of
 * an article: a field for each thing kept about a company, and a column in
 * the tables of people for each kept about a person. What is answered is
 * saved as attributes, which every later email reads.
 */
import type { GoalKeep } from "../goals/index.ts";
import type { TaskAnswers, TaskCell, TaskField } from "./form.ts";
import { isReliable } from "./research-form.ts";

/** The tables whose rows are people. */
export const PEOPLE_TABLES: readonly string[] = Object.freeze(["people", "people_from_tools"]);

export const keepName = ({ key }: Pick<GoalKeep, "key">): string => `keep_${key}`;

const of = (keeps: readonly GoalKeep[], target: GoalKeep["appliesTo"]) =>
  keeps.filter(({ appliesTo }) => appliesTo === target);

const FORMS = {
  text: "a few words",
  number: "a number",
  yes_no: "true or false",
  link: "its full https:// address",
} as const;

const fieldFor = (keep: GoalKeep): TaskField => ({
  name: keepName(keep),
  label: keep.title,
  kind: keep.valueType,
  required: false,
  // An address is its own source.
  source: keep.valueType !== "link",
  help: `${keep.description} Leave it out when no page says it.`,
});

/** The form with what the goal asks to keep. */
export function withKeeps(form: readonly TaskField[], keeps: readonly GoalKeep[]): TaskField[] {
  const columns = of(keeps, "contact");
  const taken = new Set(form.map(({ name }) => name));
  const help = columns
    .map((keep) => `${keepName(keep)}: ${FORMS[keep.valueType]}. ${keep.description}`)
    .join(" ");
  return [
    ...form.map((field) =>
      columns.length === 0 || !PEOPLE_TABLES.includes(field.name)
        ? field
        : {
            ...field,
            options: [...(field.options ?? []), ...columns.map(keepName)],
            help: `${field.help ?? ""} For each person also, when you know it: ${help}`.trim(),
          },
    ),
    ...of(keeps, "company")
      .map(fieldFor)
      .filter(({ name }) => !taken.has(name)),
  ];
}

export type KeptValue = string | number | boolean;

/** One value to keep; `person` is the name in the row, null for the company's own. */
export interface Kept {
  readonly key: string;
  readonly person: string | null;
  readonly value: KeptValue;
}

/** A cell as the keep's type has it: tables hold only text and numbers. */
function cellValue({ valueType }: GoalKeep, cell: TaskCell | undefined): KeptValue | null {
  if (cell === undefined || cell === null) return null;
  const text = String(cell).trim();
  if (text === "") return null;
  switch (valueType) {
    case "number":
      return Number.isFinite(Number(text)) ? Number(text) : null;
    case "yes_no":
      return /^(true|yes)$/i.test(text) ? true : /^(false|no)$/i.test(text) ? false : null;
    default:
      return text;
  }
}

export function keptIn(answers: TaskAnswers, keeps: readonly GoalKeep[]): Kept[] {
  const ofCompany = of(keeps, "company").flatMap((keep) => {
    const answer = answers[keepName(keep)];
    const value = isReliable(answer) ? answer.value : null;
    return value === null || typeof value === "object"
      ? []
      : [{ key: keep.key, person: null, value }];
  });
  const rows = PEOPLE_TABLES.flatMap((name) => {
    const value = answers[name]?.value;
    return Array.isArray(value) ? value.filter((row) => typeof row !== "string") : [];
  });
  const ofPeople = rows.flatMap((row) =>
    of(keeps, "contact").flatMap((keep) => {
      const person = row["name"];
      const value = cellValue(keep, row[keepName(keep)]);
      return typeof person !== "string" || value === null ? [] : [{ key: keep.key, person, value }];
    }),
  );
  return [...ofCompany, ...ofPeople];
}
