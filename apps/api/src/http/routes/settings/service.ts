/**
 * The settings service for one request, and who is changing a setting. The
 * caller comes from the shared resolver that T-014 installs (until then it
 * refuses everyone, as the permission guard does).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import {
  createSettings,
  kvSettingsCache,
  type SettingChange,
  type Settings,
} from "../../../platform/settings/index.ts";
import type { AppEnv } from "../../types.ts";
import { callerOf, type Caller } from "../events/caller.ts";

export function settingsOf(c: Context<AppEnv>): Settings {
  const runtime = createEventRuntime(c.env);
  return createSettings({
    runtime,
    cache: kvSettingsCache(c.env.CACHE, runtime.now),
    logger: c.get("logger"),
  });
}

/** The audit actor and correlation id of a change; a change needs a named person. */
export function changeBy(c: Context<AppEnv>, caller: Caller): SettingChange {
  if (caller.userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: caller.userId, correlationId: c.get("correlationId") };
}

export { callerOf };
