/**
 * Giving out the next task (CR-185). Choosing a task and marking it as held
 * is one statement, and D1 runs one at a time, so however many agents ask
 * in the same instant each gets a different one. The order is stored and
 * read from an index. A task is offered only to an agent that has its
 * tools, did not give it up before, and works for a person who may see it.
 */
import {
  TASK_HELD_PER_WORKSPACE_MAX,
  TASK_IDLE_SPREAD_SECONDS,
  TASK_IDLE_WAIT_SECONDS,
  TASK_SMALL_HELD_PER_AGENT_MAX,
} from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  allAmong,
  and,
  asc,
  eq,
  gt,
  increment,
  inArray,
  lessThan,
  not,
  or,
  taskHistory,
  taskPauses,
  tasks,
} from "@ce/db";
import { anyTask, isConflict } from "../change.ts";
import type { AgentRow, Condition, TaskContext, TaskRow, TaskViewer } from "../context.ts";
import { typeVersion } from "../types/store.ts";
import { WORKSPACE_PAUSE } from "./agents.ts";
import type { WorkContext } from "../replies/material.ts";
import { answer, type TaskOutcome } from "./answer.ts";
import { briefOf } from "./brief.ts";
import { whyNone } from "./none.ts";
import { suitable } from "./suitable.ts";
import { wakeDue } from "./wake.ts";

export interface TakeRequest {
  /** The agent's own number for this request; the same number gets the same task. */
  readonly requestId: string;
  /** Only tasks of these types; none for any. */
  readonly typeIds?: readonly string[] | undefined;
  /** It can wait and ask again by itself. */
  readonly canWait?: boolean | undefined;
}

const heldBy = (agent: AgentRow, now: number) =>
  and(eq(tasks.status, "taken"), eq(tasks.agentId, agent.id), gt(tasks.wakeAt, now));

/** Takes the first suitable task in the stored order; null when there is none. */
async function claim(
  context: TaskContext,
  agent: AgentRow,
  viewer: TaskViewer,
  request: TakeRequest,
): Promise<TaskRow | null> {
  const { repository, runtime } = context;
  const now = runtime.now();
  const changeId = runtime.newId("cor");
  const mine = heldBy(agent, now);
  // One task at a time, or a few small ones.
  const room = or(
    not(repository.exists(tasks, mine)),
    and(
      eq(tasks.small, true),
      lessThan(repository.count(tasks, mine), TASK_SMALL_HELD_PER_AGENT_MAX),
      not(repository.exists(tasks, and(mine, eq(tasks.small, false)))),
    ),
  );
  const next = repository.first(tasks, tasks.id, {
    where: and(
      suitable(context, agent, viewer, request.typeIds),
      allAmong(tasks.tools, agent.tools),
      room,
    ),
    orderBy: [asc(tasks.priority), asc(tasks.dueOrder), asc(tasks.createdAt), asc(tasks.id)],
  });
  const [taken] = await runtime.db.batch([
    repository.update(
      tasks,
      {
        status: "taken",
        attempt: increment(tasks.attempt, 1),
        // The wrong results of the one before do not count against this one (CR-221).
        tries: 0,
        version: increment(tasks.version, 1),
        changeId,
        agentId: agent.id,
        lastAgentId: agent.id,
        takeKey: takeKeyOf(agent, request.requestId),
        takenAt: now,
        wakeAt: increment(tasks.holdMs, now),
      },
      and(
        eq(tasks.id, next),
        lessThan(repository.count(tasks, eq(tasks.status, "taken")), TASK_HELD_PER_WORKSPACE_MAX),
        not(pausedFor(context, agent)),
      ),
    ),
    repository.insertFrom(
      taskHistory,
      tasks,
      {
        taskId: tasks.id,
        version: tasks.version,
        kind: "taken",
        typeId: tasks.typeId,
        mailboxId: tasks.mailboxId,
        attempt: tasks.attempt,
        agentId: agent.id,
        failed: false,
      },
      eq(tasks.changeId, changeId),
    ),
  ]);
  return taken[0] ?? null;
}

const takeKeyOf = (agent: AgentRow, requestId: string) => `${agent.id}:${requestId}`;

/** Whether the workspace or the person behind the agent is paused. */
function pausedFor({ repository }: Pick<TaskContext, "repository">, agent: AgentRow): Condition {
  return repository.exists(taskPauses, inArray(taskPauses.scope, [WORKSPACE_PAUSE, agent.userId]));
}

async function isPaused(context: TaskContext, agent: AgentRow): Promise<boolean> {
  if (agent.pausedAt !== null) return true;
  const rows = await context.repository.select(taskPauses, {
    where: inArray(taskPauses.scope, [WORKSPACE_PAUSE, agent.userId]),
    limit: 1,
  });
  return rows.length > 0;
}

async function given(context: WorkContext, agent: AgentRow, task: TaskRow): Promise<TaskOutcome> {
  const type = await typeVersion(context.repository, task.typeId, task.typeVersion);
  const work = await briefOf(context, task, type);
  return answer(context, "task.taken", { task, agent }, { work });
}

/** What the request with this number got before; null when it is new. */
async function repeated(
  context: WorkContext,
  agent: AgentRow,
  requestId: string,
): Promise<TaskOutcome | null> {
  const [task] = await context.repository.select(tasks, {
    where: eq(tasks.takeKey, takeKeyOf(agent, requestId)),
    limit: 1,
  });
  if (task === undefined) return null;
  if (task.status === "taken" && task.agentId === agent.id)
    return await given(context, agent, task);
  const over = {
    message: "This request number was used for a task that is over. Ask again with a new number.",
  };
  return answer(context, "task.already_accepted", { task, agent }, over);
}

/** Why the agent may take nothing although work may be ready; null when nothing holds it back. */
async function heldBack(
  context: TaskContext,
  agent: AgentRow,
  viewer: TaskViewer,
  { typeIds }: TakeRequest,
): Promise<TaskOutcome | null> {
  const { repository, runtime } = context;
  const held = await repository.select(tasks, {
    where: heldBy(agent, runtime.now()),
    orderBy: [asc(tasks.takenAt)],
    limit: TASK_SMALL_HELD_PER_AGENT_MAX,
  });
  // With a small one in hand only small ones may be added, and none is left.
  const bigger = and(suitable(context, agent, viewer, typeIds), allAmong(tasks.tools, agent.tools));
  if (
    held.some(({ small }) => !small) ||
    held.length >= TASK_SMALL_HELD_PER_AGENT_MAX ||
    (held.length > 0 && (await anyTask(context, bigger)))
  )
    return answer(
      context,
      "task.too_many_held",
      { agent },
      { held: held.map(({ id, title }) => ({ id, title })) },
    );
  const taken = await repository.select(tasks, {
    where: eq(tasks.status, "taken"),
    limit: TASK_HELD_PER_WORKSPACE_MAX,
  });
  return taken.length < TASK_HELD_PER_WORKSPACE_MAX
    ? null
    : answer(context, "task.workspace_full", { agent }, { retry_after_seconds: waitOf(agent) });
}

/** How long this agent waits: a little different for each, so that they do not all return at once. */
const waitOf = ({ number }: AgentRow) =>
  TASK_IDLE_WAIT_SECONDS + (number % TASK_IDLE_SPREAD_SECONDS);

async function nothing(
  context: TaskContext,
  agent: AgentRow,
  viewer: TaskViewer,
  request: TakeRequest,
): Promise<TaskOutcome> {
  const { why, readyAt, soon = false } = await whyNone(context, agent, viewer, request);
  const now = context.runtime.now();
  const until = Math.ceil(((readyAt ?? now) - now) / MS_PER_SECOND);
  const wait = soon ? until : Math.max(waitOf(agent), until);
  return answer(
    context,
    "task.none_ready",
    { agent },
    {
      message: why,
      next_useful_time: readyAt === null ? null : new Date(readyAt).toISOString(),
      ...(request.canWait === true || soon
        ? { next_step: "wait_and_retry" as const, retry_after_seconds: wait }
        : {}),
    },
  );
}

/** The next task for `agent`, or why there is none. */
export async function takeNext(
  context: WorkContext,
  agent: AgentRow,
  viewer: TaskViewer,
  request: TakeRequest,
): Promise<TaskOutcome> {
  const before = await repeated(context, agent, request.requestId);
  if (before !== null) return before;
  if (await isPaused(context, agent)) return answer(context, "assistant.paused", { agent });
  try {
    const task =
      (await claim(context, agent, viewer, request)) ??
      // The every-minute job puts due tasks back; an agent that waits does not have to wait for it.
      ((await wakeDue(context)) > 0 ? await claim(context, agent, viewer, request) : null);
    if (task !== null) return await given(context, agent, task);
  } catch (error) {
    // The same request arrived twice at once, and the other one took a task.
    const twin = isConflict(error) ? await repeated(context, agent, request.requestId) : null;
    if (twin === null) throw error;
    return twin;
  }
  return (
    (await heldBack(context, agent, viewer, request)) ??
    (await nothing(context, agent, viewer, request))
  );
}
