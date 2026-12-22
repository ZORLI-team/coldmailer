/**
 * Console-managed settings (F-010): the section registry, the KV cache, reads
 * and audited changes that emit setting.changed, and the cache handler.
 * Features define a section beside their code and add it in `registry.ts`.
 */
export {
  freshReadsCache,
  INSTANCE_ACCOUNT,
  kvSettingsCache,
  settingsCacheKey,
  uncachedSettings,
  type SettingsCache,
  type StoredLayer,
} from "./cache.ts";
export { SETTINGS_ERRORS } from "./errors.ts";
export { SETTINGS_CACHE_HANDLER, settingsCacheInvalidator } from "./handler.ts";
export { settingRecordSchema, type SettingRecord } from "./record.ts";
export { createSettingsRegistry, settingsSections, type SettingsRegistry } from "./registry.ts";
export {
  defineSettingsSection,
  limitBreaches,
  SECTION_KEY_PATTERN,
  SETTINGS_SCOPES,
  type LimitDirection,
  type SectionValue,
  type SettingsScope,
  type SettingsSection,
} from "./section.ts";
export {
  createSettings,
  settingChangeSchema,
  settingUpdateSchema,
  type AccountSettings,
  type SettingChange,
  type Settings,
  type SettingUpdate,
} from "./settings.ts";
