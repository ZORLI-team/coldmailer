/**
 * BuildBase's secrets in the instance vault, where first-run setup saves
 * them (`buildbase.client_secret`, `buildbase.api_token`), and the two ways
 * setup writes and reads a secret there. Values are never logged.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { SettingChange } from "../settings/index.ts";
import type { Vault } from "../vault/index.ts";

export const BUILDBASE_CLIENT_SECRET = "buildbase.client_secret";
export const BUILDBASE_API_TOKEN = "buildbase.api_token";
/** BuildBase's webhook signing secret (F-012). */
export const BUILDBASE_WEBHOOK_SECRET = "buildbase.webhook_secret";

/** Stores the secret, replacing a saved one (audited by the vault). */
export async function storeSecret(
  vault: Vault,
  name: string,
  value: string,
  change: SettingChange,
): Promise<void> {
  const account = vault.forInstance();
  const existing = await account.list();
  const who = { actor: change.actor, correlationId: change.correlationId };
  if (existing.some((secret) => secret.name === name)) await account.replace(name, value, who);
  else await account.put(name, value, who);
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

/** A saved secret's value, or null when none is saved. */
export async function savedSecret(vault: Vault, name: string): Promise<string | null> {
  try {
    return (await vault.forInstance().get(name)).reveal();
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}
