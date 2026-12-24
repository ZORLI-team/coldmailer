/**
 * Pausing and resuming (CR-185): one agent, one person's agents, one type,
 * or everything. A pause stops new tasks being given out; an agent may
 * still hand in what it holds, so no work is lost. A person's or the
 * workspace's pause also holds for an agent that asks for a new number.
 */
import { AppError } from "@ce/core/errors";
import { eq, taskAgents, taskPauses } from "@ce/db";
import type { TaskContext } from "./context.ts";
import { TASK_ERRORS } from "./errors.ts";
import { typeOf } from "./types/store.ts";
import { WORKSPACE_PAUSE } from "./work/agents.ts";

export const PAUSE_SCOPES = Object.freeze(["workspace", "person", "type", "agent"] as const);

export interface PauseChange {
  readonly scope: (typeof PAUSE_SCOPES)[number];
  /** The user, type or agent; none for the workspace, and for one's own agents. */
  readonly id?: string | undefined;
  readonly paused: boolean;
}

async function pauseAgent(
  { repository, runtime }: TaskContext,
  userId: string,
  id: string,
  paused: boolean,
): Promise<void> {
  const [agent] = await repository.update(
    taskAgents,
    paused
      ? { pausedAt: runtime.now(), pausedBy: userId }
      : { pausedAt: null, pausedBy: null, failures: 0 },
    eq(taskAgents.id, id),
  );
  if (agent === undefined) throw new AppError(TASK_ERRORS.agentNotFound);
}

export async function changePause(
  context: TaskContext,
  userId: string,
  { scope, id, paused }: PauseChange,
): Promise<void> {
  const { repository, runtime } = context;
  if (scope === "agent") {
    await pauseAgent(context, userId, id ?? "", paused);
    return;
  }
  const key =
    scope === "workspace"
      ? WORKSPACE_PAUSE
      : scope === "person"
        ? (id ?? userId)
        : (await typeOf({ db: runtime.db, repository }, id ?? "")).id;
  await (paused
    ? repository.insert(taskPauses, { scope: key, pausedBy: userId }, { ignoreConflicts: true })
    : repository.delete(taskPauses, eq(taskPauses.scope, key)));
}

/** Limits an agent to some types of task; null for all of them. */
export async function limitAgent(
  { repository }: Pick<TaskContext, "repository">,
  id: string,
  typeIds: readonly string[] | null,
): Promise<void> {
  const [agent] = await repository.update(
    taskAgents,
    { typeIds: typeIds === null ? null : [...typeIds] },
    eq(taskAgents.id, id),
  );
  if (agent === undefined) throw new AppError(TASK_ERRORS.agentNotFound);
}
