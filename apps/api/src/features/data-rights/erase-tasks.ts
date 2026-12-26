/**
 * Deleting a person from the tasks (CR-185, AC-F052-2): every task about
 * them or their conversations, and every task or line of history that names
 * them or an address of theirs, such as a lookup that listed them. A task's
 * history, skips and links go with it.
 */
import {
  containsAny,
  eq,
  inArray,
  inJsonList,
  or,
  taskHistory,
  taskLinks,
  taskRuleRuns,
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

/**
 * The ids of the tasks about the person, or that name them. Their text is
 * read once, before the batch, instead of by each of its statements (CR-235).
 */
export async function tasksNaming(
  repository: ScopedRepository,
  { contactIds, threadIds, quotes }: ErasedPerson,
): Promise<string[]> {
  const rows = await repository.select(tasks, {
    where: or(
      inJsonList(tasks.contactId, contactIds),
      inJsonList(tasks.threadId, threadIds),
      quotes.length === 0 ? undefined : containsAny(TASK_TEXT, quotes),
    ),
  });
  return rows.map((row) => row.id);
}

/** In batch order: what hangs on a task goes before it. */
export function eraseTasks(
  repository: ScopedRepository,
  { contactIds, quotes }: Pick<ErasedPerson, "contactIds" | "quotes">,
  taskIds: readonly string[],
): ScopedQuery<unknown>[] {
  return [
    // A task that waits for one of theirs goes on without it (0: due at once).
    repository.update(
      tasks,
      { wakeAt: 0 },
      and(
        eq(tasks.blockedReason, "waits_for_task"),
        inArray(
          tasks.id,
          repository.values(taskLinks, taskLinks.taskId, inJsonList(taskLinks.waitsForId, taskIds)),
        ),
      ),
    ),
    repository.delete(
      taskHistory,
      or(
        inJsonList(taskHistory.taskId, taskIds),
        quotes.length === 0 ? undefined : containsAny(HISTORY_TEXT, quotes),
      ),
    ),
    repository.delete(taskSkips, inJsonList(taskSkips.taskId, taskIds)),
    repository.delete(
      taskLinks,
      or(inJsonList(taskLinks.taskId, taskIds), inJsonList(taskLinks.waitsForId, taskIds)),
    ),
    repository.delete(tasks, inJsonList(tasks.id, taskIds)),
    repository.delete(taskRuleRuns, inJsonList(taskRuleRuns.contactId, contactIds)),
  ];
}
