/** The people a research result names (CR-185), as contact finding takes them, and their time zone. */
import { COMPANY_NAME, TIME_ZONE, type TaskAnswers, type TaskCell } from "@ce/core/tasks";
import { isTimeZone } from "../../sequences/window.ts";

export interface NamedPerson {
  readonly name: string;
  readonly title: string | null;
  /** The page that names them; null when none, or no https address, was given. */
  readonly page: string | null;
  readonly address: string | null;
}

const textOf = (cell: TaskCell | undefined): string | null =>
  typeof cell === "string" && cell.trim() !== "" ? cell.trim() : null;

function pageOf(cell: TaskCell | undefined): string | null {
  const text = textOf(cell);
  return text !== null && URL.canParse(text) && new URL(text).protocol === "https:" ? text : null;
}

const textIn = (answers: TaskAnswers, name: string): string | null => {
  const value = answers[name]?.value;
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
};

/** What the company calls itself, or null when nobody said. */
export const companyNameIn = (answers: TaskAnswers): string | null =>
  textIn(answers, COMPANY_NAME.name);

/** The time zone given for them as it was written, or null when none was. */
export const givenTimeZone = (answers: TaskAnswers): string | null =>
  textIn(answers, TIME_ZONE.name);

/** The time zone the people work in, or null when it is not known. */
export function timeZoneIn(answers: TaskAnswers): string | null {
  const zone = givenTimeZone(answers);
  return zone !== null && isTimeZone(zone) ? zone : null;
}

export function peopleIn(answers: TaskAnswers): NamedPerson[] {
  const rows = answers["people"]?.value;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (typeof row === "string") return [];
    const name = textOf(row["name"]);
    return name === null
      ? []
      : [
          {
            name,
            title: textOf(row["title"]),
            page: pageOf(row["page"]),
            address: textOf(row["address"]),
          },
        ];
  });
}
