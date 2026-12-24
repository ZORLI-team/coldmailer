/**
 * Whether a task is still the agent's to work on (CR-185). The attempt
 * number decides: once the task was taken again, by any agent, a late
 * result is refused. While nobody has, an agent whose hold ran out may
 * still finish what it began.
 */
import type { TaskCancelReason, TaskOutcomeCode } from "@ce/core/tasks";
import { and, eq, taskHistory, taskSkips } from "@ce/db";
import type { AgentRow, TaskContext, TaskRow } from "../context.ts";
import { answer, type TaskOutcome } from "./answer.ts";

export type Standing =
  | { readonly yours: true; readonly lapsed: boolean }
  | { readonly yours: false; readonly code: TaskOutcomeCode };

const ENDED = ["review", "done", "failed"];

export function standingOf(task: TaskRow, agent: AgentRow, attempt: number): Standing {
  if (task.status === "cancelled") return { yours: false, code: "task.cancelled" };
  const last = task.attempt === attempt && task.lastAgentId === agent.id;
  if (last && ENDED.includes(task.status)) return { yours: false, code: "task.already_accepted" };
  if (last && task.status === "taken") return { yours: true, lapsed: false };
  const mayReturn =
    task.status === "open" ||
    (task.status === "blocked" && task.blockedReason === "paid_unfinished");
  if (last && mayReturn) return { yours: true, lapsed: true };
  return { yours: false, code: "task.held_by_another" };
}

/** The answer to an agent whose task is no longer its own; a reply that came between is said as such. */
export async function notYours(
  context: TaskContext,
  agent: AgentRow,
  task: TaskRow,
  code: TaskOutcomeCode,
): Promise<TaskOutcome> {
  if (code !== "task.cancelled" || task.messageId === null)
    return answer(context, code, { task, agent });
  const [line] = await context.repository.select(taskHistory, {
    where: and(eq(taskHistory.taskId, task.id), eq(taskHistory.version, task.version)),
    limit: 1,
  });
  const wroteAgain = line?.data?.["why"] === ("wrote_again" satisfies TaskCancelReason);
  return answer(context, wroteAgain ? "task.subject_changed" : code, { task, agent });
}

/** For a person's retry: every agent may be offered the task again. */
export function forgetSkips({ repository }: Pick<TaskContext, "repository">, taskId: string) {
  return repository.delete(taskSkips, eq(taskSkips.taskId, taskId));
}
