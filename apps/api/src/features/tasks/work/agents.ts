/**
 * The agents at work (CR-185). Many share one person's sign-in, so each gets
 * a number the first time it asks for work and sends it with every call.
 * One that keeps failing is paused; when several fail at one type and
 * nobody succeeds, the type is paused instead, since the fault is not theirs.
 */
import {
  TASK_AGENT_FAILURES_MAX,
  TASK_TYPE_FAILING_AGENTS,
  TASK_TYPE_FAILING_MINUTES,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  desc,
  eq,
  gt,
  increment,
  isNull,
  nextAfter,
  taskAgents,
  taskHistory,
  taskPauses,
  type ScopedQuery,
} from "@ce/db";
import { type AgentRow, type TaskContext } from "../context.ts";

const DEFAULT_NAME = "Agent";
export const WORKSPACE_PAUSE = "workspace";
/** New numbers are tried again this often when several agents start at once. */
const ROUNDS = 5;

export interface AgentCall {
  /** The agent's number, from its first answer; none asks for one. */
  readonly agentId?: string | undefined;
  /** What it calls itself, such as "Research". */
  readonly name?: string | undefined;
  /** The tools it has beside the product's; left out, its earlier list stays. */
  readonly tools?: readonly string[] | undefined;
  /** Whether its app's schedule started it; read when it gets its number (CR-253). */
  readonly scheduled?: boolean | undefined;
}

/** The agent with this number, if it works under `userId`'s sign-in. */
export async function agentOf(
  { repository }: Pick<TaskContext, "repository">,
  userId: string,
  agentId: string,
): Promise<AgentRow | null> {
  const [row] = await repository.select(taskAgents, {
    where: and(eq(taskAgents.id, agentId), eq(taskAgents.userId, userId)),
    limit: 1,
  });
  return row ?? null;
}

const toolsOf = (tools: readonly string[]) =>
  [...new Set(tools.map((tool) => tool.trim().toLowerCase()))].filter((tool) => tool !== "").sort();

/** A new agent's number; the same first request gets the same one. */
async function start(
  { repository, runtime }: TaskContext,
  userId: string,
  requestId: string,
  call: AgentCall,
): Promise<AgentRow> {
  const startKey = `${userId}:${requestId}`;
  for (let round = 1; ; round += 1) {
    const [known] = await repository.select(taskAgents, {
      where: eq(taskAgents.startKey, startKey),
      limit: 1,
    });
    if (known !== undefined) return known;
    const [made] = await repository.insert(
      taskAgents,
      {
        id: newId("wrk"),
        number: nextAfter(
          repository.first(taskAgents, taskAgents.number, { orderBy: [desc(taskAgents.number)] }),
        ),
        name: call.name?.trim() ?? DEFAULT_NAME,
        userId,
        startKey,
        tools: toolsOf(call.tools ?? []),
        typeIds: null,
        failures: 0,
        pausedAt: null,
        pausedBy: null,
        lastSeenAt: runtime.now(),
        scheduled: call.scheduled ?? false,
      },
      { ignoreConflicts: true },
    );
    if (made !== undefined) return made;
    if (round >= ROUNDS) throw new Error("no agent number could be given");
  }
}

/** The agent that is calling, with its tools and time of the last call kept up to date; null when unknown. */
export async function callingAgent(
  context: TaskContext,
  userId: string,
  requestId: string,
  call: AgentCall,
): Promise<AgentRow | null> {
  if (call.agentId === undefined) return await start(context, userId, requestId, call);
  const agent = await agentOf(context, userId, call.agentId);
  if (agent === null) return null;
  return await seen(context, agent, call.tools);
}

/** Notes that the agent is there: at most once a minute, or when its tools changed. */
export async function seen(
  { repository, runtime }: TaskContext,
  agent: AgentRow,
  given?: readonly string[],
): Promise<AgentRow> {
  const now = runtime.now();
  const tools = given === undefined ? agent.tools : toolsOf(given);
  const sameTools = JSON.stringify(tools) === JSON.stringify(agent.tools);
  if (sameTools && now - agent.lastSeenAt < MS_PER_MINUTE) return agent;
  const changes = { tools, lastSeenAt: now };
  await repository.update(taskAgents, changes, eq(taskAgents.id, agent.id));
  return { ...agent, ...changes };
}

/** For the batch of a failed attempt: one more failure in a row. */
export function countFailure(
  { repository }: Pick<TaskContext, "repository">,
  agentId: string,
): ScopedQuery<unknown> {
  return repository.update(
    taskAgents,
    { failures: increment(taskAgents.failures, 1) },
    eq(taskAgents.id, agentId),
  );
}

/** For the batch of an accepted result: the row of failures is over. */
export function clearFailures(
  { repository }: Pick<TaskContext, "repository">,
  agent: AgentRow,
): ScopedQuery<unknown>[] {
  return [repository.update(taskAgents, { failures: 0 }, eq(taskAgents.id, agent.id))];
}

/** Whether several agents failed at a type of late and none succeeded. */
async function typeFails({ repository, runtime }: TaskContext, typeId: string): Promise<boolean> {
  const since = runtime.now() - TASK_TYPE_FAILING_MINUTES * MS_PER_MINUTE;
  const lines = await repository.select(taskHistory, {
    where: and(eq(taskHistory.typeId, typeId), gt(taskHistory.createdAt, since)),
    orderBy: [desc(taskHistory.createdAt)],
    // Enough lines for the failures of TASK_TYPE_FAILING_AGENTS agents, with what lies between.
    limit: TASK_TYPE_FAILING_AGENTS * TASK_AGENT_FAILURES_MAX * TASK_AGENT_FAILURES_MAX,
  });
  if (lines.some(({ kind }) => kind === "submitted" || kind === "finished")) return false;
  const failing = new Set(lines.filter(({ failed }) => failed).map(({ agentId }) => agentId));
  return failing.size >= TASK_TYPE_FAILING_AGENTS;
}

/** After a failed attempt: pauses the type when it is at fault, else the agent when it fails too often. */
export async function pauseIfFailing(
  context: TaskContext,
  agentId: string,
  typeId: string,
): Promise<void> {
  const { repository, runtime, logger } = context;
  const one = eq(taskAgents.id, agentId);
  if (await typeFails(context, typeId)) {
    await runtime.db.batch([
      repository.insert(taskPauses, { scope: typeId, pausedBy: null }, { ignoreConflicts: true }),
      repository.update(taskAgents, { failures: 0 }, one),
    ]);
    logger.warn("task type paused after failures", { typeId });
    return;
  }
  const [paused] = await repository.update(
    taskAgents,
    { pausedAt: runtime.now(), pausedBy: null },
    and(one, isNull(taskAgents.pausedAt), gt(taskAgents.failures, TASK_AGENT_FAILURES_MAX - 1)),
  );
  if (paused !== undefined) logger.warn("agent paused after failures", { agentId });
}
