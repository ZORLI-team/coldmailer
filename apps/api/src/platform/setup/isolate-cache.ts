/**
 * The setup sections, kept in the isolate for SETUP_STATE_CACHE_SECONDS in
 * front of the KV settings cache (CR-123, PERF-5). Every request reads the
 * setup state (the gate, `/config.json` and CORS, BuildBase's details), so
 * without this each one paid several KV reads. A write or clear through this
 * cache changes the isolate's copy at once; another isolate sees a change
 * within SETUP_STATE_CACHE_SECONDS, then through KV as before. Kept per KV
 * namespace, so two bindings never share entries.
 */
import { SETUP_STATE_CACHE_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import type { SettingsCache, StoredLayer } from "../settings/index.ts";

interface Entry {
  readonly layer: StoredLayer | null;
  readonly cachedAt: number;
}

const byNamespace = new WeakMap<object, Map<string, Entry>>();

function entriesOf(namespace: object): Map<string, Entry> {
  const known = byNamespace.get(namespace);
  if (known !== undefined) return known;
  const entries = new Map<string, Entry>();
  byNamespace.set(namespace, entries);
  return entries;
}

/** Forgets what this isolate holds for `namespace`; for tests that reset the instance. */
export function forgetIsolateSetup(namespace: object): void {
  byNamespace.delete(namespace);
}

export function isolateSetupCache(
  inner: SettingsCache,
  namespace: object,
  now: () => number,
): SettingsCache {
  const entries = entriesOf(namespace);
  const lifetime = SETUP_STATE_CACHE_SECONDS * MS_PER_SECOND;
  const keyOf = (account: string, section: string) => `${account}:${section}`;
  return Object.freeze({
    async read(account, section) {
      const key = keyOf(account, section);
      const held = entries.get(key);
      const age = held === undefined ? -1 : now() - held.cachedAt;
      if (held !== undefined && age >= 0 && age < lifetime) return held.layer;
      const layer = await inner.read(account, section);
      if (layer === undefined) entries.delete(key);
      else entries.set(key, { layer, cachedAt: now() });
      return layer;
    },
    async write(account, section, layer) {
      entries.set(keyOf(account, section), { layer, cachedAt: now() });
      await inner.write(account, section, layer);
    },
    async clear(account, section) {
      entries.delete(keyOf(account, section));
      await inner.clear(account, section);
    },
  } satisfies SettingsCache);
}
