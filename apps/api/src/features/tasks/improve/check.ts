/**
 * What the product asks of a suggested change to a task type (CR-185): it
 * is based on the type as it is, names tasks that show it, holds nobody's
 * address, and is not one a person turned down already.
 */
import { TASK_IMPROVE_CASES_MIN } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import {
  sentText,
  suggestedContent,
  taskTypeContentSchema,
  wantsChange,
  type TaskAnswers,
  type TaskFieldProblem,
  type TaskTypeContent,
} from "@ce/core/tasks";
import { and, eq, inArray, inJsonList, taskTypeVersions, tasks } from "@ce/db";
import type { TaskContext, TaskRow } from "../context.ts";
import { sameContent } from "../types/change.ts";
import { assertFieldsKept } from "../types/needed.ts";
import { contentOf, typeOf, type TaskType } from "../types/store.ts";
import { ENDED, ofMailbox } from "./cases.ts";
import { earlierSuggestions } from "./material.ts";

const problem = (name: string, sent: unknown, expected: string): TaskFieldProblem => ({
  name,
  code: "breaks_rule",
  sent: sentText(sent),
  expected,
});

const ADDRESS = /[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}/i;

/** The tasks named that are finished ones of this type, from the same mail. */
async function realCases({ repository }: TaskContext, task: TaskRow, named: readonly string[]) {
  return await repository.select(tasks, {
    where: and(
      inJsonList(tasks.id, named),
      eq(tasks.typeId, task.aboutTypeId ?? ""),
      ENDED,
      ofMailbox(task.mailboxId),
    ),
  });
}

/** The contents people turned down, as they would have read at the version each was made for. */
async function turnedDown(context: TaskContext, task: TaskRow): Promise<TaskTypeContent[]> {
  const refused = (await earlierSuggestions(context, task)).filter(
    ({ status, answers }) => status === "failed" && wantsChange(answers),
  );
  if (refused.length === 0) return [];
  const versions = await context.repository.select(taskTypeVersions, {
    where: and(
      eq(taskTypeVersions.typeId, task.aboutTypeId ?? ""),
      inArray(
        taskTypeVersions.version,
        refused.flatMap(({ answers }) => {
          const from = answers["version"]?.value;
          return typeof from === "number" ? [from] : [];
        }),
      ),
    ),
  });
  return refused.flatMap(({ answers }) => {
    const base = versions.find(({ version }) => version === answers["version"]?.value);
    const suggested = base === undefined ? null : suggestedContent(contentOf(base), answers);
    return suggested !== null && "content" in suggested ? [suggested.content] : [];
  });
}

/** The next version `answers` makes of `type`, or what is wrong with it. */
function nextContent(type: TaskType, answers: TaskAnswers): TaskTypeContent | TaskFieldProblem {
  const suggested = suggestedContent(type.content, answers);
  if (!("content" in suggested))
    return problem(suggested.name, answers[suggested.name]?.value, suggested.expected);
  const parsed = taskTypeContentSchema.safeParse(suggested.content);
  const at = answers["field_changes"] === undefined ? "guide" : "field_changes";
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    const name = issue?.path[0] === "guide" ? "guide" : at;
    return problem(name, answers[name]?.value, issue?.message ?? "A type that can be saved");
  }
  try {
    assertFieldsKept(type.key, parsed.data);
  } catch (error) {
    if (!isAppError(error)) throw error;
    return problem(at, answers[at]?.value, error.message);
  }
  return parsed.data;
}

export async function improveProblems(
  context: TaskContext,
  task: TaskRow,
  answers: TaskAnswers,
  { finish }: { readonly finish: boolean },
): Promise<TaskFieldProblem[]> {
  // The parts belong together, so a saved part is not judged yet.
  if (!finish || !wantsChange(answers) || task.aboutTypeId === null) return [];
  const { runtime, repository } = context;
  const type = await typeOf({ db: runtime.db, repository }, task.aboutTypeId);
  const base = answers["version"]?.value;
  if (base !== type.version)
    return [
      problem(
        "version",
        base,
        `${String(type.version)}: the type as it is now. Base the change on it: ${type.content.guide}`,
      ),
    ];
  const problems: TaskFieldProblem[] = [];
  const named = answers["cases"]?.value;
  const cases = [...new Set(Array.isArray(named) ? named.map(String) : [])];
  const real = await realCases(context, task, cases);
  if (real.length < TASK_IMPROVE_CASES_MIN)
    problems.push(
      problem(
        "cases",
        cases.length === 0 ? null : cases,
        `At least ${String(TASK_IMPROVE_CASES_MIN)} ids of tasks in the material that show it; if there are not that many, answer change: false`,
      ),
    );
  const next = nextContent(type, answers);
  if ("code" in next) return [...problems, next];
  const at = answers["guide"] === undefined ? "field_changes" : "guide";
  if (sameContent(next, type.content))
    problems.push(
      problem(at, null, "A guide or field that differs from the type now, or change: false"),
    );
  else if ((await turnedDown(context, task)).some((refused) => sameContent(refused, next)))
    problems.push(
      problem(at, answers[at]?.value, "Not what a person turned down before; or change: false"),
    );
  const address = ADDRESS.exec(JSON.stringify([next.guide, next.fields]))?.[0];
  if (address !== undefined && !JSON.stringify(type.content).includes(address))
    problems.push(problem(at, address, "No one's address: the type is for every future task"));
  return problems;
}
