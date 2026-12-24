/**
 * One agent's own limit (CR-185): `TASK_AGENT_RATE_LIMITER`, by the agent's
 * number, so an agent stuck in a loop is slowed down by itself and the
 * others of the same person work on. Without the binding (local runs) no
 * agent is slowed down; the person's own limit still holds.
 */
import { TASK_AGENT_RATE_LIMIT_PERIOD_SECONDS } from "@ce/core/constants";
import { rateLimiterOf } from "../../../config/index.ts";
import type { TaskContext } from "../context.ts";
import { answer, type TaskOutcome } from "./answer.ts";

/** The answer that slows this agent down, or null when it may go on. */
export async function slowedDown(
  env: object,
  context: Pick<TaskContext, "correlationId">,
  agentId: string,
): Promise<TaskOutcome | null> {
  const limiter = rateLimiterOf(env, "taskAgent");
  if (limiter === null) return null;
  const { success } = await limiter.limit({ key: `agent:${agentId}` });
  if (success) return null;
  const retry_after_seconds = TASK_AGENT_RATE_LIMIT_PERIOD_SECONDS;
  return answer(context, "assistant.slow_down", {}, { retry_after_seconds });
}
