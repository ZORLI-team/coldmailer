/** Vault test helpers on local D1. Keys are random per run: no key value is ever written down. */
import { newId, type Id } from "@ce/core/ids";
import { auditLog, createDatabase, dataKeys, vaultEntries, type Database } from "@ce/db";
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { KEY_BYTES, toBase64 } from "../crypto.ts";
import { createVault, type Vault } from "../vault.ts";

export const START = Date.UTC(2026, 10, 15);

/** A fresh MASTER_KEY in its documented form: base64 of 32 random bytes. */
export function randomMasterKey(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));
}

export interface VaultTest {
  db: Database;
  clock: FakeClock;
  masterKey: string;
  vault: Vault;
  /** The same database under another MASTER_KEY value (or none). */
  withKey(masterKey: string | undefined): Vault;
  workspace(): Id<"ws">;
  cleanUp(): Promise<void>;
}

export function vaultTest(): VaultTest {
  const clock = new FakeClock(START);
  const now = () => clock.now();
  const db = createDatabase(env.DB, { now });
  const masterKey = randomMasterKey();
  const used = new Set<Id<"ws">>();
  const withKey = (key: string | undefined) => createVault({ db, env: { MASTER_KEY: key }, now });
  return {
    db,
    clock,
    masterKey,
    vault: withKey(masterKey),
    withKey,
    workspace() {
      const id = newId("ws");
      used.add(id);
      return id;
    },
    async cleanUp() {
      const scopes = [db.forInstance(), ...[...used].map((id) => db.forWorkspace(id))];
      await db.batch(
        scopes.flatMap((scope) => [
          scope.delete(vaultEntries),
          scope.delete(dataKeys),
          scope.delete(auditLog),
        ]),
      );
      used.clear();
    },
  };
}

export const change = (actor = "usr_admin") => ({ actor, correlationId: newId("cor") });
