/**
 * Turning a person's decision into a change of a task type (CR-185): an
 * accepted suggestion becomes the type's next version, and a note marked
 * "always" a line of its guide. Both are saved in the decision's own batch,
 * so there is never one without the other.
 */
import { TASK_DETAILS_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { suggestedContent, wantsChange, type TaskAnswers } from "@ce/core/tasks";
import type { ScopedQuery } from "@ce/db";
import type { TaskContext, TaskRow, TaskViewer } from "../context.ts";
import { TASK_ERRORS } from "../errors.ts";
import { checkedContent, nextVersion } from "../types/change.ts";
import { typeOf, type TaskType } from "../types/store.ts";

/** What the person deciding may do beside deciding. */
export interface Rights {
  /** Whether they may change task types; asked only when a decision would. */
  readonly changeTypes: () => Promise<boolean>;
}

async function typeToChange(
  { runtime, repository }: TaskContext,
  rights: Rights,
  id: string,
): Promise<TaskType> {
  if (!(await rights.changeTypes())) throw new AppError(CORE_ERRORS.forbidden);
  return await typeOf({ db: runtime.db, repository }, id);
}

/** What saves the change `answers` suggest; nothing for any other task, or when none is suggested. */
export async function acceptSuggestion(
  context: TaskContext,
  viewer: TaskViewer,
  rights: Rights,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<ScopedQuery<unknown>[]> {
  if (task.aboutTypeId === null || !wantsChange(answers)) return [];
  const type = await typeToChange(context, rights, task.aboutTypeId);
  const suggested = suggestedContent(type.content, answers);
  if (answers["version"]?.value !== type.version || !("content" in suggested))
    throw new AppError(TASK_ERRORS.typeChanged);
  const { repository } = context;
  return nextVersion(
    { repository, actor: viewer.userId },
    type,
    checkedContent(type, suggested.content),
  );
}

/** What adds `note` to the guide of the task's type, for every task from now on. */
export async function alwaysDo(
  context: TaskContext,
  viewer: TaskViewer,
  rights: Rights,
  task: TaskRow,
  note: string,
): Promise<ScopedQuery<unknown>[]> {
  const type = await typeToChange(context, rights, task.typeId);
  const guide = `${type.content.guide}\nAlways: ${note}`;
  if (guide.length > TASK_DETAILS_MAX_CHARACTERS) throw new AppError(TASK_ERRORS.guideFull);
  const { repository } = context;
  return nextVersion(
    { repository, actor: viewer.userId },
    type,
    checkedContent(type, { ...type.content, guide }),
  );
}
