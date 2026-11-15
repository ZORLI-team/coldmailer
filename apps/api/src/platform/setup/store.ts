/**
 * Reads and changes the setup state through the settings service (F-010), so
 * each change names the version it read: of two changes at once, one fails
 * instead of being lost. That is what makes "the first person to sign in"
 * exactly one person (AC-F009-3).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import {
  INSTANCE_ACCOUNT,
  type AccountSettings,
  type SettingChange,
  type SettingsCache,
} from "../settings/index.ts";
import {
  isSetUp,
  SETUP_SECTION_KEY,
  setupStateSchema,
  type BuildBasePublic,
  type SetupState,
} from "./state.ts";

export interface StoredSetup {
  state: SetupState;
  version: number;
}

export interface SetupStore {
  /** The state, from the KV cache when it is fresh enough (the gate and `/config.json`). */
  read(): Promise<StoredSetup>;
  /** The state from D1, for decisions that must not trust a cached copy (who may set up). */
  readFresh(): Promise<StoredSetup>;
  /** Saves BuildBase's public details; the first save finishes setup. */
  saveBuildBase(buildbase: BuildBasePublic, change: SettingChange): Promise<StoredSetup>;
  /**
   * Makes `userId` the first instance admin when setup is done and nobody is
   * admin yet, which retires SETUP_TOKEN. Answers whether `userId` is an
   * instance admin afterwards.
   */
  claimFirstAdmin(userId: string, change: SettingChange): Promise<boolean>;
}

function isConflict(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.conflict.code;
}

export interface SetupStoreOptions {
  /** The instance's settings, with the setup section's registry. */
  settings: AccountSettings;
  cache: SettingsCache;
  now: () => number;
}

export function createSetupStore(options: SetupStoreOptions): SetupStore {
  const { settings, cache, now } = options;

  async function read(): Promise<StoredSetup> {
    const record = await settings.read(SETUP_SECTION_KEY);
    const state = parseWith(setupStateSchema, record.value, { source: "setup state" });
    return { state, version: record.version };
  }

  async function readFresh(): Promise<StoredSetup> {
    await cache.clear(INSTANCE_ACCOUNT, SETUP_SECTION_KEY);
    return read();
  }

  async function write(
    current: StoredSetup,
    next: SetupState,
    change: SettingChange,
  ): Promise<StoredSetup> {
    const record = await settings.update(
      SETUP_SECTION_KEY,
      { value: next, version: current.version },
      change,
    );
    return {
      state: parseWith(setupStateSchema, record.value, { source: "setup state" }),
      version: record.version,
    };
  }

  return Object.freeze({
    read,
    readFresh,
    async saveBuildBase(buildbase, change) {
      const current = await readFresh();
      const next: SetupState = {
        ...current.state,
        buildbase,
        completedAt: current.state.completedAt ?? now(),
      };
      return write(current, next, change);
    },
    async claimFirstAdmin(userId, change) {
      const current = await readFresh();
      const { state } = current;
      if (state.instanceAdmins.includes(userId)) return true;
      if (!isSetUp(state) || state.instanceAdmins.length > 0) return false;
      const next: SetupState = { ...state, instanceAdmins: [userId], tokenRetiredAt: now() };
      try {
        await write(current, next, change);
        return true;
      } catch (error) {
        // Someone else signed in first; read who won.
        if (!isConflict(error)) throw error;
        return (await readFresh()).state.instanceAdmins.includes(userId);
      }
    },
  } satisfies SetupStore);
}
