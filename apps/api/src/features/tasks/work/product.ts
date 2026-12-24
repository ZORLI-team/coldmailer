/**
 * What the product itself asks of a result, beside the form (CR-185): for
 * a task about a reply, a company, a first email or a task type, whose
 * results it acts on. Any other task has only its form.
 */
import { wantsChange, type TaskAnswers, type TaskFieldProblem } from "@ce/core/tasks";
import type { TaskRow } from "../context.ts";
import { firstEmailProblems } from "../first-emails/check.ts";
import { improveProblems } from "../improve/check.ts";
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
  if (task.aboutTypeId !== null) return await improveProblems(context, task, answers, sent);
  if (task.runId === null) return await replyProblems(context, task, answers);
  return task.contactId === null
    ? await researchProblems(context, task, answers, sent)
    : await firstEmailProblems(context, task, answers, sent);
}

/** Whether a person sees the result before it is used, whatever the type says. */
export async function personDecides(
  context: WorkContext,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<boolean> {
  // Nothing about a type changes without a person.
  if (task.aboutTypeId !== null) return wantsChange(answers);
  if (task.runId === null) return personLooks(task, answers);
  // A first email is approved in Review, not on the task.
  return task.contactId === null && (await mustHaveUnknown(context, task, answers));
}
