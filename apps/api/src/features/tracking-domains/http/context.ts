/**
 * The tracking domain operations for one request: the event runtime and
 * vault from the Worker's bindings, the request's logger, the tracking
 * domains' `fetch`, and who is changing what (in which workspace).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { workerSecretsOf } from "../../../config/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import { kvSettingsCache } from "../../../platform/settings/index.ts";
import { createVault } from "../../../platform/vault/index.ts";
import type { Actor, TrackingContext } from "../context.ts";
import { trackingFetch } from "../network.ts";
import { replaceableClock } from "../../../platform/replaceable.ts";

const clock = replaceableClock();

/** Replaces the tracking domains' clock; answers the previous one. Tests only. */
export const setTrackingClock = clock.replace;

export function trackingOf(c: Context<AppEnv>): TrackingContext {
  const runtime = createEventRuntime(c.env, { now: clock.now });
  const { MASTER_KEY } = workerSecretsOf(c.env);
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

export { changeOf } from "../../../http/routes/events/caller.ts";
