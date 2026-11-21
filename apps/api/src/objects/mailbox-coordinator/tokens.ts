/**
 * Where a mailbox's OAuth tokens live: two vault entries of the mailbox's
 * workspace (docs/ARCHITECTURE.md, Security). The mailbox feature (T-023)
 * saves both at connect with `saveMailboxTokens`; the coordinator replaces
 * the access token on each refresh, and the refresh token when the provider
 * rotates it. Both are written with the vault's audit entry, never logged.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { AccountVault, ChangeContext, SecretValue } from "../../platform/vault/index.ts";

/** The audit and event actor of the coordinator's own changes. */
export const COORDINATOR_ACTOR = "mailbox_coordinator";

export function mailboxTokenNames(mailboxId: Id<"mbx">) {
  const base = `mailbox.${mailboxId.toLowerCase()}`;
  return Object.freeze({
    accessToken: `${base}.access_token`,
    refreshToken: `${base}.refresh_token`,
  });
}

export interface MailboxTokens {
  readonly accessToken: string;
  /** Null keeps the refresh token already saved. */
  readonly refreshToken: string | null;
}

function isNotFound(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.notFound.code;
}

/** Stores the secret, or replaces it when it exists. */
async function upsert(vault: AccountVault, name: string, value: string, change: ChangeContext) {
  try {
    await vault.replace(name, value, change);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await vault.put(name, value, change);
  }
}

/** Saves the tokens (a connect, a reconnect or a refresh): reconnect replaces, never adds. */
export async function saveMailboxTokens(
  vault: AccountVault,
  mailboxId: Id<"mbx">,
  tokens: MailboxTokens,
  change: ChangeContext,
): Promise<void> {
  const names = mailboxTokenNames(mailboxId);
  await upsert(vault, names.accessToken, tokens.accessToken, change);
  if (tokens.refreshToken !== null)
    await upsert(vault, names.refreshToken, tokens.refreshToken, change);
}

/** The saved token, or null when there is none. */
export async function readMailboxToken(
  vault: AccountVault,
  mailboxId: Id<"mbx">,
  which: keyof ReturnType<typeof mailboxTokenNames>,
): Promise<SecretValue | null> {
  try {
    return await vault.get(mailboxTokenNames(mailboxId)[which]);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}
