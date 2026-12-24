/** Which open tasks an agent could be given (CR-185): what every ask for work starts from. */
import { and, eq, inJsonList, notInArray, taskPauses, tasks, taskSkips } from "@ce/db";
import { visibleTo } from "../change.ts";
import type { AgentRow, Condition, TaskContext, TaskViewer } from "../context.ts";

/** The tasks `agent` could be given, whatever holds it back at this moment. */
export function suitable(
  { repository }: Pick<TaskContext, "repository">,
  agent: AgentRow,
  viewer: TaskViewer,
  typeIds?: readonly string[],
  /** Types not given out now, as enough of their work is ready (`ahead.ts`). */
  notNow: readonly string[] = [],
): Condition | undefined {
  return and(
    eq(tasks.status, "open"),
    visibleTo(viewer),
    notInArray(
      tasks.id,
      repository.values(taskSkips, taskSkips.taskId, eq(taskSkips.agentId, agent.id)),
    ),
    notInArray(tasks.typeId, repository.values(taskPauses, taskPauses.scope)),
    agent.typeIds === null ? undefined : inJsonList(tasks.typeId, agent.typeIds),
    notNow.length === 0 ? undefined : notInArray(tasks.typeId, [...notNow]),
    typeIds === undefined ? undefined : inJsonList(tasks.typeId, typeIds),
  );
}
