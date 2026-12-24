/**
 * Deleting a person from the tasks (CR-185, AC-F052-2): every task about
 * them or their conversations, and every task or line of history that names
 * them or an address of theirs, such as a lookup that listed them. A task's
 * history and skips go with it.
 */
import {
  containsAny,
  eq,
  inJsonList,
  or,
  taskHistory,
  tasks,
  taskSkips,
  and,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";

export interface ErasedPerson {
  readonly contactIds: readonly string[];
  readonly threadIds: readonly string[];
  /** Their addresses and names. */
  readonly quotes: readonly string[];
}

const TASK_TEXT = [tasks.title, tasks.details, tasks.answers, tasks.agentNote, tasks.personNote];
const HISTORY_TEXT = [taskHistory.note, taskHistory.answers];

/** In batch order: what hangs on a task goes before it, while the task still says whose it was. */
export function eraseTasks(
  repository: ScopedRepository,
  { contactIds, threadIds, quotes }: ErasedPerson,
): ScopedQuery<unknown>[] {
  const naming = (columns: typeof TASK_TEXT | typeof HISTORY_TEXT) =>
    quotes.length === 0 ? [] : columns.map((column) => containsAny(column, quotes));
  const theirs = or(
    inJsonList(tasks.contactId, contactIds),
    inJsonList(tasks.threadId, threadIds),
    ...naming(TASK_TEXT),
  );
  return [
    repository.delete(
      taskHistory,
      or(
        repository.exists(tasks, and(eq(tasks.id, taskHistory.taskId), theirs)),
        ...naming(HISTORY_TEXT),
      ),
    ),
    repository.delete(
      taskSkips,
      repository.exists(tasks, and(eq(tasks.id, taskSkips.taskId), theirs)),
    ),
    repository.delete(tasks, theirs),
  ];
}
