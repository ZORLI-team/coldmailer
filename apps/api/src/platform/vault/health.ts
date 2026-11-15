/**
 * The vault's health (AC-F008-4). MASTER_KEY must be set, well formed and
 * able to unwrap the instance's data key (and a workspace's, when one is
 * named). Features that need secrets call `assertVaultReady` before they
 * start; `/health` reports `checkVaultHealth` (CR-023).
 */
import { toAppError } from "@ce/core/errors";
import type { Database } from "@ce/db";
import { DataKeyring } from "./data-keys.ts";
import { importMasterKey, type VaultEnv } from "./master-key.ts";

export interface VaultHealthOptions {
  db: Database;
  env: VaultEnv;
  /** A workspace whose data key is checked too. */
  workspaceId?: string;
}

export type VaultHealth =
  | {
      status: "ok";
      /** `verified` when a data key was unwrapped; `none` before the first secret is stored. */
      dataKeys: "verified" | "none";
    }
  | { status: "error"; code: string; message: string };

async function verify(options: VaultHealthOptions): Promise<"verified" | "none"> {
  const masterKey = importMasterKey(options.env.MASTER_KEY);
  await masterKey;
  const keyring = new DataKeyring(options.db, () => masterKey);
  const scopes = [options.db.forInstance()];
  if (options.workspaceId !== undefined) scopes.push(options.db.forWorkspace(options.workspaceId));
  let verified = false;
  for (const scope of scopes) if ((await keyring.current(scope)) !== null) verified = true;
  return verified ? "verified" : "none";
}

/** Never throws for a key problem: answers it, with a message safe to show. */
export async function checkVaultHealth(options: VaultHealthOptions): Promise<VaultHealth> {
  try {
    return { status: "ok", dataKeys: await verify(options) };
  } catch (error) {
    const failure = toAppError(error);
    if (!failure.code.startsWith("vault.")) throw failure;
    return { status: "error", code: failure.code, message: failure.message };
  }
}

/** Throws the vault's AppError (503) unless MASTER_KEY can open its data keys. */
export async function assertVaultReady(options: VaultHealthOptions): Promise<void> {
  await verify(options);
}
