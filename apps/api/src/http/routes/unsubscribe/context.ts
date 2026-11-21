/** The unsubscribe operations for one request: the event runtime, MASTER_KEY and the request's logger. */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { unsubscribeNow, type UnsubscribeContext } from "../../../features/suppression/index.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import type { AppEnv } from "../../types.ts";

export function unsubscribeOf(c: Context<AppEnv>): UnsubscribeContext {
  return Object.freeze({
    runtime: createEventRuntime(c.env, { now: unsubscribeNow }),
    logger: c.get("logger"),
    masterKey: setupSecretsOf(c.env).MASTER_KEY,
    correlationId: c.get("correlationId"),
  });
}
