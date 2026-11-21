/**
 * The one-time setup code (decision D-024). Instead of a SETUP_TOKEN a person
 * sets in the dashboard, the API makes a random code the first time anyone
 * opens the setup page (its first boot, as far as setup is concerned), keeps
 * only its SHA-256 hash in the instance settings, and writes the code once to
 * the Worker's logs, which only the Cloudflare account can read. Whoever
 * holds it may set the instance up until the first admin signs in.
 *
 * The code is SETUP_CODE_CHARACTERS characters of Crockford base32 (5 random
 * bits each, so 100 bits), shown in groups for reading aloud; any case, any
 * dashes or spaces, and O, I and L for 0, 1 and 1 are accepted when typed.
 * It is issued once and never rotated by a request, so nobody can replace the
 * owner's code; a lost code is replaced by setting SETUP_TOKEN, which
 * overrides it (docs/configuration.md).
 */
import { SETUP_CODE_CHARACTERS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import {
  defineSettingsSection,
  type AccountSettings,
  type SettingChange,
} from "../settings/index.ts";

export const SETUP_CODE_SECTION_KEY = "setup_code";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BITS_PER_CHARACTER = Math.log2(ALPHABET.length);
const MASK = ALPHABET.length - 1;
const GROUPS = 4;
const HEX_BASE = 16;
const HEX_WIDTH = 2;

export const setupCodeStateSchema = z.strictObject({
  /** Hex SHA-256 of the normalised code; null until the code is issued. */
  hash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  /** When the code was issued (and written to the logs). */
  issuedAt: z.number().int().nullable(),
});
export type SetupCodeState = z.infer<typeof setupCodeStateSchema>;

export const setupCodeSection = defineSettingsSection({
  key: SETUP_CODE_SECTION_KEY,
  scope: "instance",
  description: "The hash of the one-time first-run setup code and when it was issued.",
  schema: setupCodeStateSchema,
  defaults: { hash: null, issuedAt: null },
  privateFields: ["hash"],
});

/** The random bits a code carries, for documentation and tests. */
export const SETUP_CODE_BITS = SETUP_CODE_CHARACTERS * BITS_PER_CHARACTER;

/** A new random code, grouped for reading: `7KQ2M-X9D4P-...`. */
export function newSetupCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SETUP_CODE_CHARACTERS));
  // 256 is a multiple of 32, so masking each byte picks every character equally often.
  const text = [...bytes].map((byte) => ALPHABET.charAt(byte & MASK)).join("");
  const size = SETUP_CODE_CHARACTERS / GROUPS;
  return Array.from({ length: GROUPS }, (_, index) =>
    text.slice(index * size, (index + 1) * size),
  ).join("-");
}

/** What a person typed, as the code it means: upper case, no separators, Crockford's look-alikes mapped. */
export function normaliseSetupCode(typed: string): string {
  return typed.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

/** Hex SHA-256 of the normalised code: the only form that is stored. */
export async function setupCodeHash(typed: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normaliseSetupCode(typed)),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(HEX_BASE).padStart(HEX_WIDTH, "0"))
    .join("");
}

export interface StoredSetupCode {
  state: SetupCodeState;
  version: number;
}

export interface SetupCodeStore {
  /** The stored hash, read from D1 (never a cached copy: it decides who may set up). */
  read(): Promise<StoredSetupCode>;
  /**
   * Issues the code if none exists yet and answers it, the only time it is
   * ever known; answers null when a code already exists (or another request
   * issued one at the same moment).
   */
  issue(change: SettingChange): Promise<string | null>;
}

function isConflict(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.conflict.code;
}

/**
 * `freshSettings` reads D1 past the cache (`freshReadsCache`): the code's hash
 * and version must be current, and a read never deletes from KV (CR-117).
 */
export function createSetupCodeStore(
  settings: AccountSettings,
  freshSettings: AccountSettings,
  now: () => number,
): SetupCodeStore {
  async function read(): Promise<StoredSetupCode> {
    const record = await freshSettings.read(SETUP_CODE_SECTION_KEY);
    const state = parseWith(setupCodeStateSchema, record.value, { source: "setup code" });
    return { state, version: record.version };
  }
  return Object.freeze({
    read,
    async issue(change) {
      const current = await read();
      if (current.state.hash !== null) return null;
      const code = newSetupCode();
      const next: SetupCodeState = { hash: await setupCodeHash(code), issuedAt: now() };
      try {
        await settings.update(
          SETUP_CODE_SECTION_KEY,
          { value: next, version: current.version },
          change,
        );
      } catch (error) {
        if (isConflict(error)) return null;
        throw error;
      }
      return code;
    },
  } satisfies SetupCodeStore);
}
