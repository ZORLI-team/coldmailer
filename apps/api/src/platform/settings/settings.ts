/**
 * Console-managed settings (F-010): `createSettings({ runtime, cache, logger })`
 * reads and changes a section for a workspace (`forWorkspace(id)`) or for the
 * instance (`forInstance()`).
 *
 * - A workspace reads the effective value: its override, kept within the
 *   instance's limits, else the instance's value, else the section default.
 * - A change names the version it was based on; it writes the next version,
 *   an audit entry (actor, before, after; private fields left out) and
 *   `setting.changed` in one batch, then clears the cached layer (AC-F010-2).
 * - A workspace override past an instance limit is refused (AC-F010-3).
 */
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import { createEvent, EVENT_CATALOG } from "@ce/core/events";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { and, auditLog, eq, settings } from "@ce/db";
import { z } from "zod";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { SettingsCache } from "./cache.ts";
import { SETTINGS_ERRORS } from "./errors.ts";
import {
  auditSnapshot,
  bySection,
  cacheAccount,
  cachedLayer,
  currentRow,
  layerOf,
  parsedValue,
  repositoryOf,
  type LayerAccount,
} from "./layers.ts";
import { settingRecord, type SettingRecord } from "./record.ts";
import { settingsSections, type SettingsRegistry } from "./registry.ts";
import { limitBreaches, type SectionValue, type SettingsSection } from "./section.ts";

export const settingChangeSchema = z.object({
  /** A user id, an agent id or `system`. */
  actor: z.string().min(1),
  correlationId: z.string().min(1),
  causationId: z.string().min(1).nullish(),
});
export type SettingChange = z.input<typeof settingChangeSchema>;

export const settingUpdateSchema = z.object({
  value: z.record(z.string(), z.unknown()),
  /** The version the change is based on; 0 when nothing was stored yet. */
  version: z.number().int().nonnegative(),
});
export type SettingUpdate = z.infer<typeof settingUpdateSchema>;

export interface SettingsOptions {
  /** The database, clock, ids and queues; the event runtime of the request or job. */
  runtime: EventRuntime;
  cache: SettingsCache;
  logger: Logger;
  sections?: SettingsRegistry;
}

export interface AccountSettings {
  /** The section as this account sees it. */
  read(section: string): Promise<SettingRecord>;
  /** The section's effective value, typed by its definition. */
  value<Value extends SectionValue>(section: SettingsSection<Value>): Promise<Value>;
  /** Writes this account's layer of the section; answers the new record. */
  update(section: string, update: SettingUpdate, change: SettingChange): Promise<SettingRecord>;
}

export interface Settings {
  forWorkspace(workspaceId: string): AccountSettings;
  forInstance(): AccountSettings;
}

export function createSettings(options: SettingsOptions): Settings {
  return Object.freeze({
    forWorkspace: (workspaceId: string) => accountSettings(options, parseId(workspaceId, "ws")),
    forInstance: () => accountSettings(options, null),
  });
}

function accountSettings(options: SettingsOptions, account: LayerAccount): AccountSettings {
  const { runtime, cache, logger } = options;
  const { db } = runtime;
  const sections = options.sections ?? settingsSections;

  /** The section, refusing a workspace change to an instance-wide one. */
  function sectionFor(key: string, writing: boolean): SettingsSection {
    const section = sections.get(key);
    if (writing && account !== null && section.scope === "instance")
      throw new AppError(SETTINGS_ERRORS.instanceOnly, { details: { section: key } });
    return section;
  }

  async function read(key: string): Promise<SettingRecord> {
    const section = sectionFor(key, false);
    const instance = await cachedLayer(db, cache, null, key);
    if (account === null || section.scope === "instance")
      return settingRecord(section, "instance", instance, null);
    return settingRecord(
      section,
      "workspace",
      instance,
      await cachedLayer(db, cache, account, key),
    );
  }

  async function checkLimits(section: SettingsSection, value: SectionValue): Promise<void> {
    if (account === null) return;
    const instance = layerOf(await currentRow(db, null, section.key));
    const bounds = parsedValue(section, instance) ?? section.defaults;
    const fields = limitBreaches(section, value, bounds);
    if (fields.length > 0)
      throw new AppError(SETTINGS_ERRORS.overLimit, { details: { section: section.key, fields } });
  }

  async function clearCache(key: string): Promise<void> {
    try {
      await cache.clear(cacheAccount(account), key);
    } catch (error) {
      // The setting.changed handler clears it again; at worst it expires (AC-F010-2).
      const { code, kind } = toAppError(error);
      logger.warn("settings cache left to the change handler", { section: key, code, kind });
    }
  }

  async function update(
    key: string,
    input: SettingUpdate,
    change: SettingChange,
  ): Promise<SettingRecord> {
    const section = sectionFor(key, true);
    const who = parseWith(settingChangeSchema, change, { source: "setting change" });
    const { version: basedOn } = parseWith(settingUpdateSchema, input, { source: "setting" });
    const value = parseWith(section.schema, input.value, { source: "setting value" });
    await checkLimits(section, value);
    const current = await currentRow(db, account, key);
    const currentVersion = current?.version ?? 0;
    if (basedOn !== currentVersion)
      throw new AppError(CORE_ERRORS.conflict, {
        message: "This setting changed since you loaded it. Load it again and retry.",
        details: { section: key, version: currentVersion },
      });
    if (current !== undefined && JSON.stringify(current.value) === JSON.stringify(value))
      return read(key);
    await commitChange(section, current, value, who);
    await clearCache(key);
    return read(key);
  }

  async function commitChange(
    section: SettingsSection,
    current: Awaited<ReturnType<typeof currentRow>>,
    value: SectionValue,
    who: z.output<typeof settingChangeSchema>,
  ): Promise<void> {
    const repository = repositoryOf(db, account);
    const version = (current?.version ?? 0) + 1;
    const uow = repository.unitOfWork();
    // Replacing the row (delete the version read, insert the next) makes a
    // concurrent change fail on the unique section index instead of being lost.
    if (current !== undefined)
      uow.add(
        repository.delete(
          settings,
          and(bySection(section.key), eq(settings.version, current.version)),
        ),
      );
    uow.add(
      repository.insert(settings, { section: section.key, version, value, updatedBy: who.actor }),
    );
    uow.add(
      repository.insert(auditLog, {
        actor: who.actor,
        action: "setting.changed",
        subject: `setting:${section.key}`,
        before: auditSnapshot(section, current === undefined ? null : layerOf(current)),
        after: auditSnapshot(section, { version, value }),
        correlationId: who.correlationId,
      }),
    );
    const event = createEvent(
      EVENT_CATALOG.settingChanged,
      {
        workspaceId: account,
        correlationId: who.correlationId,
        causationId: who.causationId ?? null,
        subject: `setting:${section.key}`,
        actor: who.actor,
        payload: {
          scope: account === null ? "instance" : "workspace",
          section: section.key,
          version,
        },
      },
      { newId: runtime.newId, now: runtime.now },
    );
    await commitAndDispatch(runtime, uow, [event], logger);
  }

  return Object.freeze({
    read,
    async value<Value extends SectionValue>(section: SettingsSection<Value>): Promise<Value> {
      const record = await read(section.key);
      return parseWith(section.schema, record.value, { source: "setting value" });
    },
    update,
  } satisfies AccountSettings);
}
