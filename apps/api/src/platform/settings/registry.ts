/**
 * The settings section registry (docs/ARCHITECTURE.md, Extension points). A
 * feature adds its section with one line below:
 *
 *   settingsSections.define(defineSettingsSection({ key, scope, description, schema, defaults }));
 *
 * Sections are defined in the feature's own folder; the routes, cache, audit
 * and setting.changed come with the registry.
 */
import { AppError } from "@ce/core/errors";
import { SETTINGS_ERRORS } from "./errors.ts";
import type { SettingsSection } from "./section.ts";

export interface SettingsRegistry {
  /** Adds a section; a key registered twice stops the Worker at start-up. */
  define(section: SettingsSection): SettingsRegistry;
  /** The section, or 404 `setting.unknown_section`. */
  get(key: string): SettingsSection;
  has(key: string): boolean;
  list(): readonly SettingsSection[];
}

export function createSettingsRegistry(): SettingsRegistry {
  const sections = new Map<string, SettingsSection>();
  const registry: SettingsRegistry = {
    define(section) {
      if (sections.has(section.key))
        throw new AppError(SETTINGS_ERRORS.invalidSection, {
          details: { section: section.key, reason: "already registered" },
        });
      sections.set(section.key, section);
      return registry;
    },
    get(key) {
      const section = sections.get(key);
      if (section === undefined)
        // Names the sections there are, so an agent that guessed one can choose (CR-165).
        throw new AppError(SETTINGS_ERRORS.unknownSection, {
          message: `There is no settings section with this name. The sections are: ${[...sections.keys()].join(", ")}.`,
          details: { section: key },
        });
      return section;
    },
    has: (key) => sections.has(key),
    list: () => [...sections.values()],
  };
  return registry;
}

/** Every settings section of the product. Features add theirs here. */
export const settingsSections = createSettingsRegistry();
