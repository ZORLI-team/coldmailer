/**
 * First-run setup (F-009) for one request or job: who may change setup, the
 * BuildBase credential test and storage, and the first-admin claim that
 * sign-in (T-014) calls.
 *
 * BuildBase's client secret and org API token go to the instance's vault
 * (`buildbase.client_secret`, `buildbase.api_token`); its public details go
 * to the setup state. Nothing is saved unless the credential test passed.
 */
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import type { Fetch } from "../../observability/index.ts";
import { createSettings, type SettingChange, type SettingsCache } from "../settings/index.ts";
import {
  assertVaultReady,
  checkVaultHealth,
  createVault,
  type Vault,
  type VaultHealth,
} from "../vault/index.ts";
import {
  publicPart,
  testBuildBaseCredentials,
  type BuildBaseCredentials,
  type BuildBaseCredentialTest,
} from "./credentials.ts";
import { setupSections, isSetUp, type SetupState } from "./state.ts";
import { createSetupStore, type SetupStore, type StoredSetup } from "./store.ts";
import { checkSetupToken, setupSecretsOf, tokenRetired, type SetupSecrets } from "./token.ts";

export const BUILDBASE_CLIENT_SECRET = "buildbase.client_secret";
export const BUILDBASE_API_TOKEN = "buildbase.api_token";

/** The audit actor of a change made with SETUP_TOKEN, before anyone can sign in. */
export const SETUP_TOKEN_ACTOR = "setup_token";

export interface SetupOptions {
  runtime: EventRuntime;
  cache: SettingsCache;
  logger: Logger;
  /** The Worker's environment, for SETUP_TOKEN and MASTER_KEY (read by name only). */
  env: object;
  fetch: Fetch;
  credentialTest?: BuildBaseCredentialTest;
}

/** Who is changing setup: the holder of SETUP_TOKEN, or a signed-in instance admin. */
export type SetupActor = { via: "token" } | { via: "admin"; userId: string };

export interface SetupStatus {
  /** `required` until BuildBase details are saved; every other route answers 503 till then. */
  status: "required" | "complete";
  buildbase: SetupState["buildbase"];
  /** Whether the first admin has signed in (and SETUP_TOKEN stopped working). */
  adminClaimed: boolean;
  tokenAccepted: boolean;
  vault: VaultHealth;
}

export interface Setup {
  store: SetupStore;
  /** Checks SETUP_TOKEN against the current state (read from D1, not the cache). */
  checkToken(token: string): Promise<StoredSetup>;
  /** True when `userId` is an instance admin. */
  isInstanceAdmin(userId: string): Promise<boolean>;
  status(stored: StoredSetup): Promise<SetupStatus>;
  saveBuildBase(
    credentials: BuildBaseCredentials,
    actor: SetupActor,
    returnUrl: string,
  ): Promise<StoredSetup>;
  /** Called by sign-in (T-014) for each person who signs in; answers whether they are instance admin. */
  claimFirstAdmin(userId: string, correlationId: string): Promise<boolean>;
}

function actorName(actor: SetupActor): string {
  return actor.via === "token" ? SETUP_TOKEN_ACTOR : actor.userId;
}

async function storeSecret(vault: Vault, name: string, value: string, change: SettingChange) {
  const account = vault.forInstance();
  const existing = await account.list();
  const who = { actor: change.actor, correlationId: change.correlationId };
  if (existing.some((secret) => secret.name === name)) await account.replace(name, value, who);
  else await account.put(name, value, who);
}

export function createSetup(options: SetupOptions): Setup {
  const { runtime, cache, logger } = options;
  const secrets: SetupSecrets = setupSecretsOf(options.env);
  const vaultEnv = { MASTER_KEY: secrets.MASTER_KEY };
  const vault = createVault({ db: runtime.db, env: vaultEnv, now: runtime.now });
  const settings = createSettings({
    runtime,
    cache,
    logger,
    sections: setupSections,
  }).forInstance();
  const store = createSetupStore({ settings, cache, now: runtime.now });
  const credentialTest = options.credentialTest ?? testBuildBaseCredentials;

  return Object.freeze({
    store,
    async checkToken(token) {
      const stored = await store.readFresh();
      await checkSetupToken(stored.state, secrets, token);
      return stored;
    },
    async isInstanceAdmin(userId) {
      return (await store.readFresh()).state.instanceAdmins.includes(userId);
    },
    async status(stored) {
      const { state } = stored;
      return {
        status: isSetUp(state) ? "complete" : "required",
        buildbase: state.buildbase,
        adminClaimed: state.instanceAdmins.length > 0,
        tokenAccepted: !tokenRetired(state),
        vault: await checkVaultHealth({ db: runtime.db, env: vaultEnv }),
      };
    },
    async saveBuildBase(credentials, actor, returnUrl) {
      await assertVaultReady({ db: runtime.db, env: vaultEnv });
      await credentialTest(credentials, { fetch: options.fetch, returnUrl });
      const change = { actor: actorName(actor), correlationId: logger.correlationId };
      await storeSecret(vault, BUILDBASE_CLIENT_SECRET, credentials.clientSecret, change);
      await storeSecret(vault, BUILDBASE_API_TOKEN, credentials.apiToken, change);
      const stored = await store.saveBuildBase(publicPart(credentials), change);
      logger.info("setup saved BuildBase details", { via: actor.via, version: stored.version });
      return stored;
    },
    async claimFirstAdmin(userId, correlation) {
      const admin = await store.claimFirstAdmin(userId, {
        actor: userId,
        correlationId: correlation,
      });
      if (admin) logger.info("an instance admin signed in");
      return admin;
    },
  } satisfies Setup);
}
