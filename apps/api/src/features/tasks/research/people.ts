/** The people a research result names (CR-185), as contact finding takes them, and their time zone. */
import { IMPORT_FIELD_MAX_CHARACTERS } from "@ce/core/constants";
import {
  COMPANY_NAME,
  TIME_ZONE,
  TOOL_PEOPLE,
  type TaskAnswers,
  type TaskCell,
} from "@ce/core/tasks";
import { isTimeZone } from "../../sequences/window.ts";

export interface NamedPerson {
  readonly name: string;
  readonly title: string | null;
  /** The page that names them; null when none, or no https address, was given. */
  readonly page: string | null;
  readonly address: string | null;
}

/** A person a tool of the agent's own found (CR-250): the agent's word, looked up by nobody else. */
export interface ToolPerson {
  readonly name: string;
  readonly title: string | null;
  readonly address: string;
  /** What the agent says it used, such as Hunter. */
  readonly tool: string;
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

/** The rows of the answer that hold a name, an address and a tool. */
export function toolPeopleIn(answers: TaskAnswers): ToolPerson[] {
  const rows = answers[TOOL_PEOPLE.name]?.value;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (typeof row === "string") return [];
    const [name, address, tool] = [row["name"], row["address"], row["tool"]].map(textOf);
    return name == null || address == null || tool == null
      ? []
      : [
          {
            name,
            title: textOf(row["title"]),
            address,
            tool: tool.slice(0, IMPORT_FIELD_MAX_CHARACTERS),
          },
        ];
  });
}
