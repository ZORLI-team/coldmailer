/**
 * SETUP_TOKEN, a Worker secret a person sets before the first visit. It opens
 * setup until the first admin signs in (AC-F009-3); after that it never works
 * again, and only an instance admin may change setup (AC-F009-4).
 */
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { SETUP_ERRORS } from "./errors.ts";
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

/** Throws unless `given` is SETUP_TOKEN and the token still works. */
export async function checkSetupToken(
  state: SetupState,
  secrets: SetupSecrets,
  given: string,
): Promise<void> {
  if (tokenRetired(state)) throw new AppError(SETUP_ERRORS.tokenRetired);
  const expected = secrets.SETUP_TOKEN?.trim() ?? "";
  if (expected === "") throw new AppError(SETUP_ERRORS.tokenNotConfigured);
  if (!(await sameToken(expected, given.trim()))) throw new AppError(SETUP_ERRORS.invalidToken);
}
