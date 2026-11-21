/** Settings test helpers: the service on local D1 and KV, with recording queues and a fake clock. */
import { newId, type Id } from "@ce/core/ids";
import {
  asc,
  auditLog,
  outboxEvents,
  processedEvents,
  settings,
  type ScopedRepository,
} from "@ce/db";
import { env } from "cloudflare:workers";
import { testRuntime, type TestRuntime } from "../../../events/fixtures/runtime.ts";
import { loggerFor } from "../../../events/runtime.ts";
import {
  INSTANCE_ACCOUNT,
  kvSettingsCache,
  settingsCacheKey,
  type SettingsCache,
} from "../cache.ts";
import { createSettings, type Settings } from "../settings.ts";
import { testSections } from "./sections.ts";

export interface SettingsTest extends TestRuntime {
  settings: Settings;
  cache: SettingsCache;
  workspace(): Id<"ws">;
  /** Audit rows of a workspace (or the instance, for null), oldest first. */
  audit(workspaceId: Id<"ws"> | null): Promise<(typeof auditLog.$inferSelect)[]>;
  outbox(workspaceId: Id<"ws"> | null): Promise<(typeof outboxEvents.$inferSelect)[]>;
  cleanUp(): Promise<void>;
}

export const change = (actor = "usr_admin") => ({ actor, correlationId: newId("cor") });

/** Raw KV text of a cached layer. */
export const cachedText = (account: string, section: string) =>
  env.CACHE.get(settingsCacheKey(account, section));

export function settingsTest(): SettingsTest {
  const base = testRuntime();
  const cache = kvSettingsCache(env.CACHE, () => base.clock.now());
  const logger = loggerFor(base.runtime, newId("cor"));
  const used = new Set<Id<"ws">>();
  const scope = (id: Id<"ws"> | null): ScopedRepository =>
    id === null ? base.runtime.db.forInstance() : base.runtime.db.forWorkspace(id);
  return {
    ...base,
    cache,
    settings: createSettings({ runtime: base.runtime, cache, logger, sections: testSections() }),
    workspace() {
      const id = newId("ws");
      used.add(id);
      return id;
    },
    audit: async (id) => scope(id).select(auditLog, { orderBy: [asc(auditLog.seq)] }),
    outbox: async (id) =>
      scope(id).select(outboxEvents, { orderBy: [asc(outboxEvents.createdAt)] }),
    async cleanUp() {
      const scopes = [null, ...used].map(scope);
      await base.runtime.db.batch(
        scopes.flatMap((each) => [
          each.delete(settings),
          each.delete(auditLog),
          each.delete(outboxEvents),
          each.delete(processedEvents),
        ]),
      );
      const accounts = [INSTANCE_ACCOUNT, ...used];
      await Promise.all(
        accounts.flatMap((account) =>
          ["test_outreach", "test_platform"].map((section) => cache.clear(account, section)),
        ),
      );
      used.clear();
    },
  };
}
