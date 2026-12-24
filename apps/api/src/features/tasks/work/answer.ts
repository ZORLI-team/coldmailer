/**
 * The one form of every answer to an agent at work (CR-185): what happened,
 * in a fixed code and a plain sentence, the one action to take next, and
 * the task as it stands. The same for success, refusal and an empty list.
 */
import { TASK_RESULT_TRIES_MAX } from "@ce/core/constants";
import {
  TASK_OUTCOMES,
  type NextStep,
  type TaskFieldProblem,
  type TaskOutcomeCode,
  type TaskStatus,
} from "@ce/core/tasks";
import type { AgentRow, TaskContext, TaskRow } from "../context.ts";
import type { TaskWork } from "./brief.ts";

export interface TaskOutcome {
  readonly ok: boolean;
  readonly code: TaskOutcomeCode;
  readonly message: string;
  readonly next_step: NextStep;
  readonly fields?: TaskFieldProblem[];
  readonly retry_after_seconds?: number;
  readonly task?: {
    readonly id: string;
    readonly status: TaskStatus;
    readonly attempt: number;
    readonly tries_left: number;
    readonly held_until: string | null;
  };
  /** The agent's own number and name, to send with every later call. */
  readonly agent?: { readonly id: string; readonly name: string };
  /** What to do, on the answer that gives a task. */
  readonly work?: TaskWork;
  /** The tasks already held, when it may hold no more. */
  readonly held?: { readonly id: string; readonly title: string }[];
  /** When there may be work again. */
  readonly next_useful_time?: string | null;
  /** Finds this call in the logs. */
  readonly reference: string;
}

type Extras = Partial<Omit<TaskOutcome, "ok" | "code" | "reference" | "task" | "agent">>;

export const agentName = ({ name, number }: AgentRow): string => `${name} ${String(number)}`;

const isoOf = (time: number | null) => (time === null ? null : new Date(time).toISOString());

export function answer(
  { correlationId }: Pick<TaskContext, "correlationId">,
  code: TaskOutcomeCode,
  subject: { task?: TaskRow | null; agent?: AgentRow | null } = {},
  extras: Extras = {},
): TaskOutcome {
  const { ok, next, message } = TASK_OUTCOMES[code];
  const { task, agent } = subject;
  return {
    ok,
    code,
    message,
    next_step: next,
    ...extras,
    ...(task === undefined || task === null
      ? {}
      : {
          task: {
            id: task.id,
            status: task.status,
            attempt: task.attempt,
            tries_left: Math.max(TASK_RESULT_TRIES_MAX - task.tries, 0),
            held_until: task.status === "taken" ? isoOf(task.wakeAt) : null,
          },
        }),
    ...(agent === undefined || agent === null
      ? {}
      : { agent: { id: agent.id, name: agentName(agent) } }),
    reference: correlationId,
  };
}
