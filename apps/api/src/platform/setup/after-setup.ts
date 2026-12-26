/**
 * BuildBase's details after setup (T-087): the deployment screen changes
 * them with a secret left out keeping the saved one (replace-only, never
 * shown back), tests the saved ones without changing anything, and reads
 * the secrets' masked forms. First-run setup's credential test (AC-F009-2)
 * runs before anything is saved.
 */
import { AppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { Fetch } from "../../observability/index.ts";
import type { SecretMetadata, Vault } from "../vault/index.ts";
import { publicPart, type BuildBaseChanges, type BuildBaseCredentialTest } from "./credentials.ts";
import { SETUP_ERRORS } from "./errors.ts";
import {
  BUILDBASE_API_TOKEN,
  BUILDBASE_CLIENT_SECRET,
  savedSecret,
  withSecrets,
} from "./secrets.ts";
import type { SetupStore, StoredSetup } from "./store.ts";

export interface AfterSetupOptions {
  vault: Vault;
  /** Throws unless MASTER_KEY opens the vault. */
  vaultReady: () => Promise<void>;
  store: SetupStore;
  credentialTest: BuildBaseCredentialTest;
  fetch: Fetch;
  logger: Logger;
}

export interface AfterSetup {
  updateBuildBase(
    changes: BuildBaseChanges,
    via: "token" | "admin",
    actor: string,
    returnUrl: string,
  ): Promise<StoredSetup>;
  testSavedBuildBase(returnUrl: string): Promise<void>;
  savedSecrets(): Promise<ReadonlyMap<string, SecretMetadata>>;
}

export function createAfterSetup(options: AfterSetupOptions): AfterSetup {
  const { vault, store, credentialTest, logger } = options;
  return Object.freeze({
    async updateBuildBase(changes, via, actor, returnUrl) {
      await options.vaultReady();
      const clientSecret =
        changes.clientSecret ?? (await savedSecret(vault, BUILDBASE_CLIENT_SECRET));
      const apiToken = changes.apiToken ?? (await savedSecret(vault, BUILDBASE_API_TOKEN));
      if (clientSecret === null || apiToken === null) {
        const fields = [
          ...(clientSecret === null ? ["clientSecret"] : []),
          ...(apiToken === null ? ["apiToken"] : []),
        ];
        throw new AppError(SETUP_ERRORS.secretMissing, { details: { fields } });
      }
      const credentials = { ...changes, clientSecret, apiToken };
      await credentialTest(credentials, { fetch: options.fetch, returnUrl });
      const change = { actor, correlationId: logger.correlationId };
      const stored = await withSecrets(
        vault,
        {
          ...(changes.clientSecret === undefined
            ? {}
            : { [BUILDBASE_CLIENT_SECRET]: clientSecret }),
          ...(changes.apiToken === undefined ? {} : { [BUILDBASE_API_TOKEN]: apiToken }),
        },
        change,
        () => store.saveBuildBase(publicPart(credentials), change),
      );
      logger.info("BuildBase details changed after setup", {
        via,
        version: stored.version,
        clientSecretReplaced: changes.clientSecret !== undefined,
        apiTokenReplaced: changes.apiToken !== undefined,
      });
      return stored;
    },
    async testSavedBuildBase(returnUrl) {
      const { state } = await store.readFresh();
      if (state.buildbase === null) throw new AppError(SETUP_ERRORS.required);
      await options.vaultReady();
      const [clientSecret, apiToken] = await Promise.all([
        savedSecret(vault, BUILDBASE_CLIENT_SECRET),
        savedSecret(vault, BUILDBASE_API_TOKEN),
      ]);
      if (clientSecret === null || apiToken === null) throw new AppError(SETUP_ERRORS.required);
      await credentialTest(
        { ...state.buildbase, clientSecret, apiToken },
        { fetch: options.fetch, returnUrl },
      );
    },
    async savedSecrets() {
      const secrets = await vault.forInstance().list();
      return new Map(secrets.map((secret) => [secret.name, secret]));
    },
  } satisfies AfterSetup);
}
