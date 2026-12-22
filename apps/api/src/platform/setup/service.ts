/**
 * First-run setup (F-009) for one request or job: who may change setup, the
 * BuildBase credential test and storage, and the first-admin claim that
 * sign-in (T-014) calls.
 *
 * BuildBase's client secret and org API token go to the instance's vault
 * (`buildbase.client_secret`, `buildbase.api_token`); its public details go
 * to the setup state. Nothing is saved unless the credential test passed.
 *
 * Decision D-024: setup is opened by the one-time setup code the API writes
 * to its logs (`setup-code.ts`) or the SETUP_TOKEN override; the first admin
 * claim needs the same proof, and the app origins can be saved here.
 */
import { AppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { AppOriginPolicy } from "../../config/index.ts";
import { type WorkerSecrets, workerSecretsOf } from "../../config/index.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { Fetch } from "../../observability/index.ts";
import { createSettings, freshReadsCache, type SettingsCache } from "../settings/index.ts";
import { appOriginsSection, appOriginsWriter } from "./app-origins.ts";
import {
  assertVaultReady,
  checkVaultHealth,
  createVault,
  type SecretMetadata,
  type VaultHealth,
} from "../vault/index.ts";
import {
  publicPart,
  testBuildBaseCredentials,
  type BuildBaseChanges,
  type BuildBaseCredentials,
  type BuildBaseCredentialTest,
} from "./credentials.ts";
import { createAfterSetup } from "./after-setup.ts";
import { BUILDBASE_API_TOKEN, BUILDBASE_CLIENT_SECRET, storeSecret } from "./secrets.ts";
import { createSetupCodeStore } from "./setup-code.ts";
import { setupSections, isSetUp, type SetupState } from "./state.ts";
import { createSetupStore, type SetupStore, type StoredSetup } from "./store.ts";
import { checkRecoveryToken, checkSetupToken, hasSetupToken, tokenRetired } from "./token.ts";

export { BUILDBASE_API_TOKEN, BUILDBASE_CLIENT_SECRET } from "./secrets.ts";

/** The audit actor of a change made with the setup code or SETUP_TOKEN, before anyone can sign in. */
export const SETUP_TOKEN_ACTOR = "setup_token";

/** BuildBase's webhook signing secret in the instance vault, as `platform/provisioning` names it (F-012). */
export const BUILDBASE_WEBHOOK_SECRET = "buildbase.webhook_secret";

export interface SetupOptions {
  runtime: EventRuntime;
  cache: SettingsCache;
  logger: Logger;
  /** The Worker's environment, for SETUP_TOKEN and MASTER_KEY (read by name only). */
  env: object;
  fetch: Fetch;
  credentialTest?: BuildBaseCredentialTest;
}

/** Who is changing setup: the holder of the setup code (or SETUP_TOKEN), or a signed-in instance admin. */
export type SetupActor = { via: "token" } | { via: "admin"; userId: string };

/** How setup is opened now: the logged setup code, the SETUP_TOKEN override, or only by an instance admin. */
export type SetupAccessKind = "setup_code" | "setup_token" | "admin";

/** What anyone may know before entering the code: enough to show the checklist's first steps. */
export interface PublicSetupStatus {
  status: "required" | "complete";
  adminClaimed: boolean;
  access: SetupAccessKind;
  /** Whether MASTER_KEY is set and well formed (the details come after the code). */
  vaultReady: boolean;
}

export interface SetupStatus {
  /** `required` until BuildBase details are saved; every other route answers 503 till then. */
  status: "required" | "complete";
  buildbase: SetupState["buildbase"];
  /** Whether the first admin has signed in (and the setup code stopped working). */
  adminClaimed: boolean;
  tokenAccepted: boolean;
  vault: VaultHealth;
  access: SetupAccessKind;
  /** Whether BuildBase's webhook signing secret is in the vault. */
  webhookSecret: boolean;
  /** Which app origins may call the API, and where that came from. */
  appOrigins: { source: AppOriginPolicy["source"]; origins: string[]; site: string | null } | null;
}

export interface Setup {
  store: SetupStore;
  /** Checks the setup code (or SETUP_TOKEN) against the current state (read from D1, not the cache). */
  checkToken(token: string): Promise<StoredSetup>;
  /**
   * Break-glass (CR-117): accepts SETUP_TOKEN even after an admin exists, for
   * replacing BuildBase's details only; the state read from D1.
   */
  checkRecovery(token: string): Promise<StoredSetup>;
  /** Issues the setup code and writes it to the logs, unless one exists or it is not needed (D-024). */
  issueSetupCode(): Promise<void>;
  /** True when `userId` is an instance admin. */
  isInstanceAdmin(userId: string): Promise<boolean>;
  publicStatus(): Promise<PublicSetupStatus>;
  status(stored: StoredSetup, appOrigins?: AppOriginPolicy | null): Promise<SetupStatus>;
  /** The saved app origins (cached read, for every request's runtime config). */
  savedAppOrigins(): Promise<readonly string[]>;
  /** Saves the app origins; an empty list goes back to the derived default. */
  saveAppOrigins(origins: readonly string[], actor: SetupActor): Promise<void>;
  saveBuildBase(
    credentials: BuildBaseCredentials,
    actor: SetupActor,
    returnUrl: string,
  ): Promise<StoredSetup>;
  /**
   * Changes BuildBase's details after setup (T-087): a secret left out keeps
   * the saved one; the credential test runs on the result before anything is
   * saved, and only the secrets given are replaced.
   */
  updateBuildBase(
    changes: BuildBaseChanges,
    actor: SetupActor,
    returnUrl: string,
  ): Promise<StoredSetup>;
  /** Runs the credential test on the saved details and secrets; changes nothing (T-087). */
  testSavedBuildBase(returnUrl: string): Promise<void>;
  /** Masked metadata of the instance's secrets, by name (never a value). */
  savedSecrets(): Promise<ReadonlyMap<string, SecretMetadata>>;
  /**
   * Called by sign-in (T-014) for each person who signs in; answers whether
   * they are instance admin. Nobody becomes the first admin without `proof`,
   * the setup code (or SETUP_TOKEN) the same browser entered (D-024). The
   * first claim also pins `appOrigin`, the browser's own origin, as the only
   * app origin when none was saved, so the derived default (every origin on
   * the API's domain) stops trusting sibling sites once the app is known.
   */
  claimFirstAdmin(
    userId: string,
    correlationId: string,
    proof?: string,
    appOrigin?: string,
  ): Promise<boolean>;
}

function actorName(actor: SetupActor): string {
  return actor.via === "token" ? SETUP_TOKEN_ACTOR : actor.userId;
}

function accessKind(state: SetupState, secrets: WorkerSecrets): SetupAccessKind {
  if (tokenRetired(state)) return "admin";
  return hasSetupToken(secrets) ? "setup_token" : "setup_code";
}

export function createSetup(options: SetupOptions): Setup {
  const { runtime, cache, logger } = options;
  const secrets: WorkerSecrets = workerSecretsOf(options.env);
  const vaultEnv = { MASTER_KEY: secrets.MASTER_KEY };
  const vault = createVault({ db: runtime.db, env: vaultEnv, now: runtime.now });
  const settings = createSettings({
    runtime,
    cache,
    logger,
    sections: setupSections,
  }).forInstance();
  const freshSettings = createSettings({
    runtime,
    cache: freshReadsCache(cache),
    logger,
    sections: setupSections,
  }).forInstance();
  const store = createSetupStore({ settings, freshSettings, now: runtime.now });
  const codes = createSetupCodeStore(settings, freshSettings, runtime.now);
  const credentialTest = options.credentialTest ?? testBuildBaseCredentials;
  const origins = appOriginsWriter(settings, freshSettings);
  const vaultHealth = () => checkVaultHealth({ db: runtime.db, env: vaultEnv });
  const afterSetup = createAfterSetup({
    vault,
    vaultReady: () => assertVaultReady({ db: runtime.db, env: vaultEnv }),
    store,
    credentialTest,
    fetch: options.fetch,
    logger,
  });

  async function issueSetupCode(): Promise<void> {
    if (hasSetupToken(secrets) || tokenRetired((await store.read()).state)) return;
    const code = await codes.issue({ actor: "system", correlationId: logger.correlationId });
    if (code === null) return;
    // Decision D-024: the code is shown once, in the Worker's logs, which only the account can read.
    logger.info("first-run setup code issued: enter it on the app's setup page", {
      setupCode: code,
    });
  }

  async function checkToken(token: string): Promise<StoredSetup> {
    const stored = await store.readFresh();
    if (!hasSetupToken(secrets) && !tokenRetired(stored.state)) await issueSetupCode();
    const { state: code } = await codes.read();
    await checkSetupToken(stored.state, secrets, token, code.hash);
    return stored;
  }

  async function isInstanceAdmin(userId: string): Promise<boolean> {
    return (await store.readFresh()).state.instanceAdmins.includes(userId);
  }

  async function proofAccepted(proof: string): Promise<boolean> {
    try {
      await checkToken(proof);
      return true;
    } catch (error) {
      if (error instanceof AppError) return false;
      throw error;
    }
  }

  return Object.freeze({
    store,
    checkToken,
    async checkRecovery(token) {
      await checkRecoveryToken(secrets, token);
      return store.readFresh();
    },
    issueSetupCode,
    isInstanceAdmin,
    async publicStatus() {
      const { state } = await store.read();
      return {
        status: isSetUp(state) ? "complete" : "required",
        adminClaimed: state.instanceAdmins.length > 0,
        access: accessKind(state, secrets),
        vaultReady: (await vaultHealth()).status === "ok",
      };
    },
    async status(stored, appOrigins = null) {
      const { state } = stored;
      const names = (await vault.forInstance().list()).map((secret) => secret.name);
      return {
        status: isSetUp(state) ? "complete" : "required",
        buildbase: state.buildbase,
        adminClaimed: state.instanceAdmins.length > 0,
        tokenAccepted: !tokenRetired(state),
        vault: await vaultHealth(),
        access: accessKind(state, secrets),
        webhookSecret: names.includes(BUILDBASE_WEBHOOK_SECRET),
        appOrigins:
          appOrigins === null ? null : { ...appOrigins, origins: [...appOrigins.origins] },
      };
    },
    async savedAppOrigins() {
      return (await settings.value(appOriginsSection)).origins;
    },
    async saveAppOrigins(list, actor) {
      await origins.save(list, { actor: actorName(actor), correlationId: logger.correlationId });
      logger.info("setup saved the app origins", { via: actor.via, count: list.length });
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
    async updateBuildBase(changes, actor, returnUrl) {
      return afterSetup.updateBuildBase(changes, actor.via, actorName(actor), returnUrl);
    },
    testSavedBuildBase: (returnUrl) => afterSetup.testSavedBuildBase(returnUrl),
    savedSecrets: () => afterSetup.savedSecrets(),
    async claimFirstAdmin(userId, correlation, proof, appOrigin) {
      if (await isInstanceAdmin(userId)) return true;
      // D-024: signing in first is not enough; the browser must hold the setup code.
      if (proof === undefined || !(await proofAccepted(proof))) return false;
      const admin = await store.claimFirstAdmin(userId, {
        actor: userId,
        correlationId: correlation,
      });
      if (!admin) return admin;
      logger.info("an instance admin signed in");
      await origins.pin(appOrigin, { actor: userId, correlationId: correlation });
      return admin;
    },
  } satisfies Setup);
}
