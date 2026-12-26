/**
 * The settings cache in KV (AC-F010-2). Each layer (the instance's value of a
 * section, or one workspace's override) is cached on its own, so a change
 * clears exactly one key. An entry is trusted for SETTINGS_CACHE_SECONDS at
 * most, by its own timestamp and by KV's expiry, so even a missed clear is
 * gone within that time. KV is never the source of truth: a miss reads D1.
 */
import { SETTINGS_CACHE_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";

/** `instance`, or the workspace id of an override. */
export type SettingsAccount = string;
export const INSTANCE_ACCOUNT = "instance";

/** One stored layer of a section; null when nothing is stored (the default applies). */
export const storedLayerSchema = z.strictObject({
  value: z.record(z.string(), z.unknown()),
  version: z.number().int().positive(),
  updatedAt: z.number().int(),
  updatedBy: z.string().nullable(),
});
export type StoredLayer = z.infer<typeof storedLayerSchema>;

const entrySchema = z.strictObject({
  cachedAt: z.number().int(),
  layer: storedLayerSchema.nullable(),
});

export interface SettingsCache {
  /** The cached layer (null: nothing stored), or undefined on a miss or a stale entry. */
  read(account: SettingsAccount, section: string): Promise<StoredLayer | null | undefined>;
  write(account: SettingsAccount, section: string, layer: StoredLayer | null): Promise<void>;
  clear(account: SettingsAccount, section: string): Promise<void>;
}

export function settingsCacheKey(account: SettingsAccount, section: string): string {
  return `settings:${account}:${section}`;
}

export function kvSettingsCache(kv: KVNamespace, now: () => number = Date.now): SettingsCache {
  const lifetime = SETTINGS_CACHE_SECONDS * MS_PER_SECOND;
  return Object.freeze({
    async read(account, section) {
      const raw = await kv.get(settingsCacheKey(account, section), "json");
      const entry = entrySchema.safeParse(raw);
      if (!entry.success) return undefined;
      const age = now() - entry.data.cachedAt;
      return age >= 0 && age < lifetime ? entry.data.layer : undefined;
    },
    async write(account, section, layer) {
      const entry = { cachedAt: now(), layer };
      // Best effort: KV refuses a second write to one key within a second (429), and a
      // missed cache write only means the next read goes to D1. It never fails a request.
      await kv
        .put(settingsCacheKey(account, section), JSON.stringify(entry), {
          expirationTtl: SETTINGS_CACHE_SECONDS,
        })
        .catch(() => undefined);
    },
    async clear(account, section) {
      await kv.delete(settingsCacheKey(account, section));
    },
  } satisfies SettingsCache);
}

/**
 * The cache for reads that must come from D1 (who may set up, a version to
 * change): every read misses, and the layer read is written back (best
 * effort), so the cached copy is refreshed rather than cleared. Clearing
 * before such a read used a KV delete per request, which KV refuses under
 * load (429) and which failed the read (CR-117). If the write-back is
 * refused too, a stale entry lives at most SETTINGS_CACHE_SECONDS, as with
 * any missed clear; a change still clears its key (`settings.ts`).
 */
export function freshReadsCache(cache: SettingsCache): SettingsCache {
  return Object.freeze({
    read: () => Promise.resolve(undefined),
    write: (account, section, layer) => cache.write(account, section, layer),
    clear: (account, section) => cache.clear(account, section),
  } satisfies SettingsCache);
}

/** No cache: every read comes straight from D1, so a changed value applies at once. */
export const uncachedSettings: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});
