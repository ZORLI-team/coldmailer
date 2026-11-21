/**
 * The model layer for one request: its context from the Worker's bindings
 * (the request's logger and clock), and who is changing what, in which
 * workspace.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { modelChoiceSchema, type ModelChoice, type ModelChoiceInput } from "@ce/core/models";
import { parseWith } from "@ce/core/validation";
import type { Context } from "hono";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { modelsContextFor, type ModelsChange, type ModelsContext } from "../context.ts";

let clock: () => number = Date.now;

/** Replaces the model layer's clock in requests; answers the previous one. Tests only. */
export function setModelsClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

export function modelsOf(c: Context<AppEnv>): ModelsContext {
  const { MASTER_KEY } = setupSecretsOf(c.env);
  return modelsContextFor(
    { ...c.env, MASTER_KEY },
    { now: () => clock(), logger: c.get("logger") },
  );
}

/** The signed-in person acting; an instance admin's change names no workspace. */
export async function actorOf(c: Context<AppEnv>): Promise<ModelsChange> {
  const { userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, correlationId: c.get("correlationId") };
}

/** The signed-in person acting, in the workspace the request names. */
export async function changeOf(
  c: Context<AppEnv>,
): Promise<ModelsChange & { workspaceId: Id<"ws"> }> {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, workspaceId, correlationId: c.get("correlationId") };
}

/** A body's model choice, with the defaults filled in. */
export function choiceOf(body: ModelChoiceInput): ModelChoice {
  return parseWith(modelChoiceSchema, body, { source: "model profile" });
}
