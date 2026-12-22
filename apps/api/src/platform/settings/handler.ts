/**
 * Clears a changed section's cached layer when `setting.changed` arrives
 * (AC-F010-2). The change already cleared it in the request; this covers a
 * clear that failed there, and any read that cached the old row while the
 * change was committing. Clearing twice is harmless, so the handler is
 * idempotent; a KV failure is retried.
 */
import { EVENT_CATALOG, type EventEnvelope } from "@ce/core/events";
import { parseWith } from "@ce/core/validation";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler } from "../../events/registry.ts";
import { INSTANCE_ACCOUNT, kvSettingsCache, type SettingsCache } from "./cache.ts";

export const SETTINGS_CACHE_HANDLER = "settings.cache_invalidator";

/** The Worker's KV cache, read from the bindings of the running Worker. */
async function workerCache(): Promise<SettingsCache> {
  const env = await workerEnv();
  return kvSettingsCache(env.CACHE);
}

export function settingsCacheInvalidator(
  cacheOf: () => Promise<SettingsCache> = workerCache,
): EventHandler {
  return Object.freeze({
    name: SETTINGS_CACHE_HANDLER,
    async handle(event: EventEnvelope) {
      const payload = parseWith(EVENT_CATALOG.settingChanged.schema, event.payload, {
        source: "setting.changed payload",
      });
      const cache = await cacheOf();
      await cache.clear(event.workspaceId ?? INSTANCE_ACCOUNT, payload.section);
    },
  } satisfies EventHandler);
}
