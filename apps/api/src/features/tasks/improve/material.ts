/**
 * What an agent suggests a change to a task type from (CR-185): the type as
 * it is now, how its tasks turned out, the ones that teach something, and
 * what was suggested before.
 */
import {
  TASK_IMPROVE_CASES_MIN,
  TASK_IMPROVE_CASES_SHOWN,
  TASK_IMPROVE_EARLIER_SHOWN,
} from "@ce/core/constants";
import { UNTRUSTED_TEXT_RULE } from "@ce/core/untrusted";
import { fieldsReadOf, wantsChange, WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { and, desc, emailGroups, eq, inArray, isNotNull, lt, tasks } from "@ce/db";
import { reasonLines } from "../../results/index.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { typeOf, type TaskType } from "../types/store.ts";
import { ofMailbox, workToStudy, type Study } from "./cases.ts";
import { toldCases } from "./told.ts";

export interface Suggesting {
  readonly type: TaskType;
  readonly study: Study;
}

/** The type a suggestion is about and the work it looks at. */
export async function suggestingFor(
  { runtime, repository }: Pick<TaskContext, "runtime" | "repository">,
  task: Pick<TaskRow, "aboutTypeId" | "mailboxId" | "createdAt">,
): Promise<Suggesting | null> {
  if (task.aboutTypeId === null) return null;
  const type = await typeOf({ db: runtime.db, repository }, task.aboutTypeId);
  const studied = { typeId: type.id, key: type.key, mailboxId: task.mailboxId };
  return { type, study: await workToStudy(repository, studied, task.createdAt) };
}

/** The last suggestions about the type that ended before this one, newest first. */
export async function earlierSuggestions(
  { repository }: Pick<TaskContext, "repository">,
  task: Pick<TaskRow, "aboutTypeId" | "mailboxId" | "createdAt">,
): Promise<TaskRow[]> {
  if (task.aboutTypeId === null) return [];
  return await repository.select(tasks, {
    where: and(
      eq(tasks.aboutTypeId, task.aboutTypeId),
      ofMailbox(task.mailboxId),
      inArray(tasks.status, ["done", "failed"]),
      lt(tasks.createdAt, task.createdAt),
    ),
    orderBy: [desc(tasks.createdAt)],
    limit: TASK_IMPROVE_EARLIER_SHOWN,
  });
}

function outcomeOf({ status, answers, personNote }: TaskRow): string {
  const why = answers["why"]?.value;
  const said = typeof why === "string" ? why : "";
  if (status === "failed") return `- Turned down (${personNote ?? "no reason given"}): ${said}`;
  return wantsChange(answers) ? `- Accepted: ${said}` : `- No change needed: ${said}`;
}

/** What people said about whole groups of first emails. */
async function groupNotes({ repository }: Pick<TaskContext, "repository">, key: string) {
  if (key !== WRITE_FIRST_EMAIL) return [];
  const groups = await repository.select(emailGroups, {
    where: isNotNull(emailGroups.note),
    orderBy: [desc(emailGroups.createdAt)],
    limit: TASK_IMPROVE_EARLIER_SHOWN,
  });
  return groups.map(
    ({ note, writtenWith }) => `- Emails written with ${writtenWith}: ${note ?? ""}`,
  );
}

/** Which reasons to write bring replies (CR-189), for the type that writes first emails. */
const reasonsOf = async ({ runtime, repository }: TaskContext, key: string) =>
  key === WRITE_FIRST_EMAIL ? await reasonLines(repository, runtime.now()) : [];

const section = (title: string, lines: readonly string[]): string[] =>
  lines.length === 0 ? [] : [[`## ${title}`, ...lines].join("\n")];

export async function toImprove(context: TaskContext, task: TaskRow): Promise<string | null> {
  const suggesting = await suggestingFor(context, task);
  if (suggesting === null) return null;
  const { type, study } = suggesting;
  const { name, description, guide, fields } = type.content;
  const shown = study.cases.slice(0, TASK_IMPROVE_CASES_SHOWN);
  const [told, earlier, notes, reasons] = await Promise.all([
    toldCases(context.repository, shown),
    earlierSuggestions(context, task),
    groupNotes(context, type.key),
    reasonsOf(context, type.key),
  ]);
  const turnedDown = study.finished.filter(({ status }) => status === "failed").length;
  const kept = fieldsReadOf(type.key).map((field) => field.name);
  return [
    UNTRUSTED_TEXT_RULE,
    `## The type now: ${name}, version ${String(type.version)}\n${description}`,
    `### Guide\n${guide}`,
    `### Fields\n${fields.map((field) => JSON.stringify(field)).join("\n")}`,
    ...(kept.length === 0
      ? []
      : [`The product acts on these fields, so they stay as they are: ${kept.join(", ")}.`]),
    `## How its tasks turned out\nOf the last ${String(study.finished.length)} finished tasks, ${String(study.cases.length)} were changed, turned down or sent back by a check; ${String(turnedDown)} of them were turned down. The others were used as they were. A change must name at least ${String(TASK_IMPROVE_CASES_MIN)} of the tasks below.`,
    ...section("The tasks to learn from, newest first", told),
    ...section("What people said about groups of these emails", notes),
    ...section("How they did, by why they were written", reasons),
    ...section("Suggested before", earlier.map(outcomeOf)),
  ].join("\n\n");
}
