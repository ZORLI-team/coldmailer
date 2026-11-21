/**
 * What the CRM handler runs with outside a request: the workspace's
 * settings read straight from D1 (a changed `crm` section applies at once)
 * and the workspace's vault when MASTER_KEY is there (else no CRM is used).
 */
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../../config/index.ts";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import { createSettings, type SettingsCache } from "../../platform/settings/index.ts";
import { setupSecretsOf } from "../../platform/setup/index.ts";
import { createVault } from "../../platform/vault/index.ts";
import type { CrmAccount } from "./providers.ts";

/** Answers the CRM account of a workspace. */
export type CrmAccounts = (workspaceId: string) => CrmAccount;
export type CrmAccountsSource = (logger: Logger) => Promise<CrmAccounts>;

/** Reads straight from D1 (no KV). */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

export function crmAccountsOf(
  runtime: EventRuntime,
  logger: Logger,
  masterKey: string | undefined,
): CrmAccounts {
  const settings = createSettings({ runtime, cache: UNCACHED, logger });
  const vault =
    masterKey === undefined || masterKey === ""
      ? null
      : createVault({ db: runtime.db, env: { MASTER_KEY: masterKey }, now: runtime.now });
  return (workspaceId) => ({
    settings: settings.forWorkspace(workspaceId),
    vault: vault === null ? null : vault.forWorkspace(workspaceId),
  });
}

export function crmAccountsFor(env: WorkerBindings, logger: Logger): CrmAccounts {
  const { MASTER_KEY } = setupSecretsOf(env);
  return crmAccountsOf(createEventRuntime(env), logger, MASTER_KEY);
}

export const workerCrmAccounts: CrmAccountsSource = async (logger) => {
  const { env } = await import("cloudflare:workers");
  return crmAccountsFor(env, logger);
};
