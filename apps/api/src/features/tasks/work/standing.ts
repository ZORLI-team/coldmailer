/**
 * Whether a task is still the agent's to work on (CR-185). The attempt
 * number decides: once the task was taken again, by any agent, a late
 * result is refused. While nobody has, an agent whose hold ran out may
 * still finish what it began.
 */
import { eq, taskSkips } from "@ce/db";
import type { TaskOutcomeCode } from "@ce/core/tasks";
import type { AgentRow, TaskContext, TaskRow } from "../context.ts";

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

/** For a person's retry: every agent may be offered the task again. */
export function forgetSkips({ repository }: Pick<TaskContext, "repository">, taskId: string) {
  return repository.delete(taskSkips, eq(taskSkips.taskId, taskId));
}
