/**
 * MASTER_KEY, a Worker secret set by a person: the base64 form of 32 random
 * bytes (`openssl rand -base64 32`). It only wraps the per-account data keys;
 * secrets are never encrypted with it directly (AC-F008-1).
 */
import { AppError } from "@ce/core/errors";
import { fromBase64, importAesKey, KEY_BYTES } from "./crypto.ts";
import { VAULT_ERRORS } from "./errors.ts";

/** The part of the Worker's environment the vault reads. */
export interface VaultEnv {
  MASTER_KEY?: string | undefined;
}

/** Imports MASTER_KEY, or throws `vault.master_key_missing` or `vault.master_key_invalid`. */
export async function importMasterKey(value: string | undefined): Promise<CryptoKey> {
  const text = value?.trim() ?? "";
  if (text === "") throw new AppError(VAULT_ERRORS.masterKeyMissing);
  const raw = fromBase64(text);
  if (raw === null || raw.length !== KEY_BYTES) throw new AppError(VAULT_ERRORS.masterKeyInvalid);
  return importAesKey(new Uint8Array(raw));
}
