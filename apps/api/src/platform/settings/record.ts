/**
 * What a read of a section answers: the effective value, where it came from,
 * the version and author of the layer being read, and (for a workspace) the
 * instance limits its override must stay within.
 */
import { z } from "zod";
import type { StoredLayer } from "./cache.ts";
import { parsedValue } from "./layers.ts";
import {
  SETTINGS_SCOPES,
  withinLimits,
  type LimitDirection,
  type SectionValue,
  type SettingsScope,
  type SettingsSection,
} from "./section.ts";

export const settingRecordSchema = z.strictObject({
  section: z.string(),
  /** Where the section applies: the whole instance, or each workspace. */
  scope: z.enum(SETTINGS_SCOPES),
  /** The layer read and changed here: the instance's value, or this workspace's override. */
  layer: z.enum(SETTINGS_SCOPES),
  value: z.record(z.string(), z.unknown()),
  /** `default`: nothing stored; `instance`: the instance's value; `workspace`: the override. */
  source: z.enum(["default", "instance", "workspace"]),
  /** The layer's version; 0 when nothing is stored. A change names it. */
  version: z.number().int().nonnegative(),
  updatedAt: z.number().int().nullable(),
  updatedBy: z.string().nullable(),
  /** The instance's bounds on this workspace's override (AC-F010-3). */
  limits: z.array(
    z.strictObject({
      field: z.string(),
      direction: z.enum(["atMost", "atLeast"]),
      bound: z.number(),
    }),
  ),
});
export type SettingRecord = z.infer<typeof settingRecordSchema>;

type Limit = SettingRecord["limits"][number];

function limitsOf(section: SettingsSection, bounds: SectionValue): Limit[] {
  return Object.entries(section.limits).flatMap(([field, direction]: [string, LimitDirection]) => {
    const bound = bounds[field];
    return typeof bound === "number" ? [{ field, direction, bound }] : [];
  });
}

/**
 * The record of `layer` for one account. `instance` is the instance's stored
 * layer; `own` is the workspace's override (null when reading the instance).
 */
export function settingRecord(
  section: SettingsSection,
  layer: SettingsScope,
  instance: StoredLayer | null,
  own: StoredLayer | null,
): SettingRecord {
  const instanceValue = parsedValue(section, instance);
  const base = instanceValue ?? section.defaults;
  const read = layer === "instance" ? instance : own;
  const ownValue = layer === "workspace" ? parsedValue(section, own) : undefined;
  const value = ownValue === undefined ? base : withinLimits(section, ownValue, base);
  const source =
    ownValue !== undefined ? "workspace" : instanceValue !== undefined ? "instance" : "default";
  return {
    section: section.key,
    scope: section.scope,
    layer,
    value: { ...value },
    source,
    version: read?.version ?? 0,
    updatedAt: read?.updatedAt ?? null,
    updatedBy: read?.updatedBy ?? null,
    limits: layer === "workspace" ? limitsOf(section, base) : [],
  };
}
