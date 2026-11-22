/**
 * What opens setup until the first admin signs in (AC-F009-3): the one-time
 * setup code the API wrote to its logs (D-024, `setup-code.ts`), or, when a
 * person set one, the SETUP_TOKEN secret, which overrides the code. After the
 * first admin signs in neither works again, and only an instance admin may
 * change setup (AC-F009-4).
 */
import { SETUP_TOKEN_MIN_CHARACTERS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { SETUP_ERRORS } from "./errors.ts";
import { setupCodeHash } from "./setup-code.ts";
import type { SetupState } from "./state.ts";

/** The secrets setup reads from the Worker's environment, by name only. */
export interface SetupSecrets {
  SETUP_TOKEN?: string | undefined;
  MASTER_KEY?: string | undefined;
}

const secretsSchema = z.object({
  SETUP_TOKEN: z.string().optional().catch(undefined),
  MASTER_KEY: z.string().optional().catch(undefined),
});

/** Reads the two secrets from the Worker's environment; anything not a string counts as unset. */
export function setupSecretsOf(env: object): SetupSecrets {
  return secretsSchema.parse(env);
}

async function digest(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
}

/** Compares in constant time: both sides are hashed to the same length first. */
export async function sameToken(expected: string, given: string): Promise<boolean> {
  const [left, right] = await Promise.all([digest(expected), digest(given)]);
  return crypto.subtle.timingSafeEqual(left, right);
}

export function tokenRetired(state: SetupState): boolean {
  return state.tokenRetiredAt !== null || state.instanceAdmins.length > 0;
}

/** True when the SETUP_TOKEN override is set: it replaces the setup code. */
export function hasSetupToken(secrets: SetupSecrets): boolean {
  return (secrets.SETUP_TOKEN?.trim() ?? "") !== "";
}

/**
 * Throws unless `given` still opens setup: SETUP_TOKEN when it is set, else
 * the setup code whose hash is `codeHash` (null: none issued yet).
 */
export async function checkSetupToken(
  state: SetupState,
  secrets: SetupSecrets,
  given: string,
  codeHash: string | null = null,
): Promise<void> {
  if (tokenRetired(state)) throw new AppError(SETUP_ERRORS.tokenRetired);
  const expected = secrets.SETUP_TOKEN?.trim() ?? "";
  if (expected !== "") {
    if (!(await sameToken(expected, given.trim()))) throw new AppError(SETUP_ERRORS.invalidToken);
    return;
  }
  if (codeHash === null) throw new AppError(SETUP_ERRORS.tokenNotConfigured);
  if (!(await sameToken(codeHash, await setupCodeHash(given))))
    throw new AppError(SETUP_ERRORS.invalidToken);
}

/**
 * Break-glass (CR-117): once an admin exists the setup code is retired, and a
 * stale BuildBase client secret then locks everyone out, since changing it
 * needs a sign-in. Whoever can set the SETUP_TOKEN secret on the API Worker
 * (Cloudflare access) may still replace BuildBase's details, and nothing else.
 * Throws unless SETUP_TOKEN is set and `given` is it.
 */
export async function checkRecoveryToken(secrets: SetupSecrets, given: string): Promise<void> {
  const expected = secrets.SETUP_TOKEN?.trim() ?? "";
  if (expected === "") throw new AppError(SETUP_ERRORS.tokenRetired);
  // A standing break-glass secret must be one nobody can guess (CR-123, SEC-4).
  if (expected.length < SETUP_TOKEN_MIN_CHARACTERS)
    throw new AppError(SETUP_ERRORS.recoveryTokenWeak);
  if (!(await sameToken(expected, given.trim()))) throw new AppError(SETUP_ERRORS.invalidToken);
}
