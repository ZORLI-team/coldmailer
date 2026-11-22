/**
 * Reading a section's stored layers: through the KV cache for reads, straight
 * from D1 when a change needs the current row. Also what the audit log keeps
 * of a value (AC-F010-4).
 */
import type { Id } from "@ce/core/ids";
import { isSecretKey, REDACTED } from "@ce/core/masking";
import { eq, settings, type Database, type Row, type ScopedRepository } from "@ce/db";
import { INSTANCE_ACCOUNT, type SettingsCache, type StoredLayer } from "./cache.ts";
import type { SectionValue, SettingsSection } from "./section.ts";

/** A workspace id, or null for the instance. */
export type LayerAccount = Id<"ws"> | null;

export type SettingRow = Row<typeof settings>;

export function repositoryOf(db: Database, account: LayerAccount): ScopedRepository {
  return account === null ? db.forInstance() : db.forWorkspace(account);
}

export function cacheAccount(account: LayerAccount): string {
  return account ?? INSTANCE_ACCOUNT;
}

export const bySection = (key: string) => eq(settings.section, key);

/** The section's row in `account`, read from D1. */
export async function currentRow(
  db: Database,
  account: LayerAccount,
  key: string,
): Promise<SettingRow | undefined> {
  const [row] = await repositoryOf(db, account).select(settings, {
    where: bySection(key),
    limit: 1,
  });
  return row;
}

export function layerOf(row: SettingRow | undefined): StoredLayer | null {
  if (row === undefined) return null;
  return {
    value: row.value as SectionValue,
    version: row.version,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy ?? null,
  };
}

/** The stored layer, from the cache when it is fresh, else from D1 (then cached). */
export async function cachedLayer(
  db: Database,
  cache: SettingsCache,
  account: LayerAccount,
  key: string,
): Promise<StoredLayer | null> {
  const cached = await cache.read(cacheAccount(account), key);
  if (cached !== undefined) return cached;
  const layer = layerOf(await currentRow(db, account, key));
  await cache.write(cacheAccount(account), key, layer);
  return layer;
}

/** The layer's value when it still matches the section's schema, else undefined. */
export function parsedValue(
  section: SettingsSection,
  layer: StoredLayer | null,
): SectionValue | undefined {
  if (layer === null) return undefined;
  const parsed = section.schema.safeParse(layer.value);
  return parsed.success ? parsed.data : undefined;
}

/** What the audit log keeps: the version and the value without private or secret-named fields. */
export function auditSnapshot(
  section: SettingsSection,
  layer: { version: number; value: SectionValue } | null,
): Record<string, unknown> | null {
  if (layer === null) return null;
  const value = Object.fromEntries(
    Object.entries(layer.value).map(([field, each]) =>
      section.privateFields.includes(field) || isSecretKey(field)
        ? [field, REDACTED]
        : [field, each],
    ),
  );
  return { version: layer.version, value };
}
