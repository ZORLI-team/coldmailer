/**
 * The tracking domain operations for one request: the event runtime and
 * vault from the Worker's bindings, the request's logger, the tracking
 * domains' `fetch`, and who is changing what (in which workspace).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import { kvSettingsCache } from "../../../platform/settings/index.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";
import type { Actor, Change, TrackingContext } from "../context.ts";
import { trackingFetch } from "../network.ts";

let clock: () => number = Date.now;

/** Replaces the tracking domains' clock; answers the previous one. Tests only. */
export function setTrackingClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

export function trackingOf(c: Context<AppEnv>): TrackingContext {
  const runtime = createEventRuntime(c.env, { now: () => clock() });
  const { MASTER_KEY } = setupSecretsOf(c.env);
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger: c.get("logger"),
    fetch: trackingFetch,
    settingsCache: kvSettingsCache(c.env.CACHE, runtime.now),
  });
}

/** The signed-in person acting; an instance admin's change names no workspace. */
export async function actorOf(c: Context<AppEnv>): Promise<Actor> {
  const { userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, correlationId: c.get("correlationId") };
}

/** The signed-in member acting, in the workspace the request names. */
export async function changeOf(c: Context<AppEnv>): Promise<Change> {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, workspaceId, correlationId: c.get("correlationId") };
}
