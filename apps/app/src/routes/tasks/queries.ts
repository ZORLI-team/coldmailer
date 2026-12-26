/**
 * The Tasks screen's data (CR-185): one group's tasks, the counts, one
 * task, the types and the agents. Agents change tasks all the time, so what
 * is open is read again every few seconds, and every change a person makes,
 * or fails to make, reads it again at once.
 */
import {
  useApiClient,
  useChangeTaskType,
  useCountTasks,
  useCreateTask,
  useCreateTaskType,
  useDecideTask,
  useEditTask,
  useFinishTask,
  useGetTask,
  useImproveTaskType,
  useLimitTaskAgent,
  useListTaskAgents,
  useListTaskTypes,
  useListTaskTypeVersions,
  usePauseTaskAgents,
  type Schemas,
} from "@ce/client";
import { TASK_SCREEN_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { useState } from "react";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";
import type { TaskGroup } from "./components/search-params.ts";
import { useRefresh } from "../../lib/refresh.ts";

export type Task = Schemas.Task;
export type TaskDetail = Schemas.TaskDetail;
export type TaskField = TaskDetail["fields"][number];
export type TaskAnswer = Schemas.TaskAnswer;
export type TaskAnswerInput = Schemas.TaskAnswerInput;
export type TaskHistoryLine = Schemas.TaskHistoryLine;
export type TaskAction = Schemas.TaskDecision["action"];
export type TaskAgent = Schemas.TaskAgent;
export type TaskType = Schemas.TaskType;
export type TypeVersion = Schemas.TaskTypeVersion;
export type TaskPriority = Task["priority"];

const refetchInterval = TASK_SCREEN_REFRESH_SECONDS * MS_PER_SECOND;

/** One group's tasks, page after page. */
export function useTaskPages(group: TaskGroup, typeId: string | undefined, enabled = true) {
  const client = useApiClient();
  return useNextPages<Task>(
    ["listTasks", group, typeId],
    (cursor) =>
      client.call("listTasks", {
        query: { group, ...(typeId === undefined ? {} : { typeId }), ...pageFrom(cursor) },
      }),
    { enabled, refetchInterval },
  );
}

export function useTaskCounts() {
  return useCountTasks({}, { enabled: useWorkspaceChosen(), refetchInterval });
}

export function useTask(taskId: string) {
  return useGetTask({ path: { taskId } }, { enabled: useWorkspaceChosen(), refetchInterval });
}

export function useTaskTypes() {
  return useListTaskTypes({}, { enabled: useWorkspaceChosen() });
}

/** A type's versions with how their tasks turned out. */
export function useTypeVersions(typeId: string) {
  return useListTaskTypeVersions({ path: { typeId } }, { enabled: useWorkspaceChosen() });
}

export function useTaskAgents() {
  return useListTaskAgents({}, { enabled: useWorkspaceChosen(), refetchInterval });
}

/** What a changed task makes out of date. */
export const TASK_CHANGED = [
  ...["listTasks", "countTasks", "getTask", "listTaskAgents"],
  // A decision may change a type: an accepted suggestion, or a note that always holds.
  ...["listTaskTypes", "listTaskTypeVersions"],
];

/** Adding, editing and deciding; a refusal refreshes too, as it means the task moved on. */
export function useTaskChanges() {
  const onSettled = useRefresh(...TASK_CHANGED);
  return {
    create: useCreateTask({ onSettled }),
    edit: useEditTask({ onSettled }),
    decide: useDecideTask({ onSettled }),
    finish: useFinishTask({ onSettled }),
  };
}
export type TaskChanges = ReturnType<typeof useTaskChanges>;

export function useAgentChanges() {
  const onSettled = useRefresh("listTaskAgents");
  return { pause: usePauseTaskAgents({ onSettled }), limit: useLimitTaskAgent({ onSettled }) };
}

export function useTypeChanges() {
  const onSuccess = useRefresh("listTaskTypes", "listTaskTypeVersions");
  return {
    create: useCreateTaskType({ onSuccess }),
    change: useChangeTaskType({ onSuccess }),
    improve: useImproveTaskType({ onSuccess: useRefresh("listTasks", "countTasks") }),
  };
}

/**
 * The version a form was opened on, so a change an agent makes meanwhile is
 * refused and not overwritten. Once the person was told, the newest one.
 */
export function useSeenVersion(
  task: Pick<Task, "version">,
  error: { code: string } | null,
): number {
  const [opened] = useState(task.version);
  return error?.code === "task.changed" ? task.version : opened;
}
