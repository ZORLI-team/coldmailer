/**
 * What the product itself asks of a result, beside the form (CR-185): for
 * a task about a reply and for one about a company, whose results it acts
 * on. Any other task has only its form.
 */
import type { TaskAnswers, TaskFieldProblem } from "@ce/core/tasks";
import type { TaskRow } from "../context.ts";
import { personLooks, replyProblems } from "../replies/check.ts";
import type { WorkContext } from "../replies/material.ts";
import { mustHaveUnknown, researchProblems } from "../research/check.ts";
import type { PageLooker } from "./pages.ts";

export async function productProblems(
  context: WorkContext,
  task: TaskRow,
  answers: TaskAnswers,
  sent: { readonly finish: boolean; readonly pages: PageLooker },
): Promise<TaskFieldProblem[]> {
  return task.runId === null
    ? await replyProblems(context, task, answers)
    : await researchProblems(context, task, answers, sent);
}

/** Whether a person sees the result before it is used, whatever the type says. */
export async function personDecides(
  context: WorkContext,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<boolean> {
  return task.runId === null
    ? personLooks(task, answers)
    : await mustHaveUnknown(context, task, answers);
}
