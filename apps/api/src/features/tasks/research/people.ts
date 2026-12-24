/** The people a research result names (CR-185), as contact finding takes them. */
import type { TaskAnswers, TaskCell } from "@ce/core/tasks";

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
