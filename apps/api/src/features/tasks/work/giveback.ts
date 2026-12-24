/**
 * An agent that cannot go on (CR-185), and one that is still at it. Each
 * reason to stop has its own way back: a missing tool goes to an agent that
 * has it, a site that is down is tried again later, missing information
 * goes to a person, and only "cannot do" counts as a failed attempt.
 */
import { TASK_FAILURES_MAX } from "@ce/core/constants";
import type { TaskGiveBackReason } from "@ce/core/tasks";
import { and, eq, gt, taskAgents, tasks, taskSkips, type ScopedQuery } from "@ce/db";
import {
  commitChange,
  findTask,
  retrying,
  type TaskChanges,
  type TaskEventName,
} from "../change.ts";
import type { AgentRow, TaskContext, TaskRow, TaskViewer } from "../context.ts";
import { held, opened, waitsForPerson, waitsForService } from "../states.ts";
import { countFailure, pauseIfFailing } from "./agents.ts";
import { answer, type TaskOutcome } from "./answer.ts";
import { notYours, standingOf } from "./standing.ts";

export interface GiveBackInput {
  readonly taskId: string;
  readonly attempt: number;
  readonly reason: TaskGiveBackReason;
  /** What was tried, what failed and what is left; or the question a person must answer. */
  readonly note: string;
  /** The tool that was missing, for `tool_missing`. */
  readonly tool?: string | undefined;
}

interface WayBack {
  readonly changes: TaskChanges;
  readonly queries: ScopedQuery<unknown>[];
  readonly failed: boolean;
}

/** Not offered to this agent again. */
const skip = ({ repository }: TaskContext, task: TaskRow, agent: AgentRow) =>
  repository.insert(taskSkips, { taskId: task.id, agentId: agent.id }, { ignoreConflicts: true });

function wayBack(
  context: TaskContext,
  agent: AgentRow,
  task: TaskRow,
  { reason, tool }: GiveBackInput,
): WayBack {
  const { repository, runtime } = context;
  switch (reason) {
    case "tool_missing": {
      const name = tool?.trim().toLowerCase() ?? "";
      if (name === "")
        return { changes: opened(task), queries: [skip(context, task, agent)], failed: false };
      // From now on only an agent with the tool is offered it, and this one no longer says it has it.
      const tools = [...new Set([...task.tools, name])];
      const left = agent.tools.filter((each) => each !== name);
      return {
        changes: { ...opened(task), tools },
        queries: [repository.update(taskAgents, { tools: left }, eq(taskAgents.id, agent.id))],
        failed: false,
      };
    }
    case "service_down":
      return { changes: waitsForService(task, runtime.now()), queries: [], failed: false };
    case "info_missing":
      return {
        changes: { ...waitsForPerson("info_missing"), lastAgentId: null },
        queries: [],
        failed: false,
      };
    case "cannot_do": {
      const failures = task.failures + 1;
      const state =
        failures >= TASK_FAILURES_MAX
          ? { ...waitsForPerson("attempts_used"), lastAgentId: null }
          : opened(task);
      return {
        changes: { ...state, failures },
        queries: [skip(context, task, agent), countFailure(context, agent.id)],
        failed: true,
      };
    }
  }
}

/** The event of a change that leaves a task blocked; none for any other. */
export function blockedEvent(changes: TaskChanges): { event?: TaskEventName } {
  const { status, blockedReason, needsPerson } = changes;
  return status === "blocked" && blockedReason !== undefined && blockedReason !== null
    ? {
        event: { type: "task.blocked", reason: blockedReason, needsPerson: needsPerson === true },
      }
    : {};
}

export async function giveBack(
  context: TaskContext,
  agent: AgentRow,
  viewer: TaskViewer,
  input: GiveBackInput,
): Promise<TaskOutcome> {
  if ((await findTask(context, input.taskId, viewer)) === null)
    return answer(context, "task.not_found", { agent });
  return await retrying(context, input.taskId, viewer, async (task) => {
    const standing = standingOf(task, agent, input.attempt);
    if (!standing.yours) return await notYours(context, agent, task, standing.code);
    const { changes, queries, failed } = wayBack(context, agent, task, input);
    const next = await commitChange(
      context,
      task,
      { ...changes, agentNote: input.note },
      {
        kind: "given_back",
        agentId: agent.id,
        note: input.note,
        failed,
        data: { reason: input.reason, ...(input.tool === undefined ? {} : { tool: input.tool }) },
      },
      { ...blockedEvent(changes), queries },
    );
    if (failed) await pauseIfFailing(context, agent.id, task.typeId);
    return answer(context, "task.given_back", { task: next, agent });
  });
}

/** A sign of life: the hold starts again from now. Not a change, so the history has no line for it. */
export async function keepHold(
  context: TaskContext,
  agent: AgentRow,
  viewer: TaskViewer,
  { taskId, attempt }: Pick<GiveBackInput, "taskId" | "attempt">,
): Promise<TaskOutcome> {
  const task = await findTask(context, taskId, viewer);
  if (task === null) return answer(context, "task.not_found", { agent });
  const now = context.runtime.now();
  const [renewed] = await context.repository.update(
    tasks,
    { wakeAt: now + task.holdMs },
    and(
      eq(tasks.id, taskId),
      eq(tasks.status, "taken"),
      eq(tasks.agentId, agent.id),
      eq(tasks.attempt, attempt),
      gt(tasks.wakeAt, now),
    ),
  );
  if (renewed !== undefined) return answer(context, "task.held", { task: renewed, agent });
  // The hold ended; it is given again while no other agent has the task.
  return await retrying(context, taskId, viewer, async (current) => {
    const standing = standingOf(current, agent, attempt);
    if (!standing.yours) return await notYours(context, agent, current, standing.code);
    const next = await commitChange(context, current, held(current, agent.id, now), {
      kind: "resumed",
      agentId: agent.id,
    });
    return answer(context, "task.held", { task: next, agent });
  });
}
