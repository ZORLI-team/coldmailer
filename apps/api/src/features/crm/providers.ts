/**
 * The workspace's CRMs (AC-F048-4): each is used only when the workspace
 * listed it in its `crm` settings AND its own key for it is in the
 * workspace vault; otherwise nothing is asked of it. The key is saved and
 * removed here, and answered only masked.
 */
import { adapterRegistry } from "@ce/adapters";
import type { CrmAdapter } from "@ce/adapters/integrations/hubspot";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { AccountSettings } from "../../platform/settings/index.ts";
import type { AccountVault } from "../../platform/vault/index.ts";
import { CRM_FEATURE_ERRORS } from "./errors.ts";
import { crmFetch } from "./network.ts";
import { CRM_PROVIDERS, crmSection, type CrmProvider } from "./section.ts";

export interface CrmProviderState {
  readonly provider: CrmProvider;
  readonly name: string;
  /** Listed in the workspace's `crm` settings. */
  readonly enabled: boolean;
  /** The workspace's key, masked; null when none is saved. */
  readonly key: string | null;
  /** True when it is used: enabled and a key is saved. */
  readonly ready: boolean;
}

export interface CrmAccount {
  readonly settings: AccountSettings;
  /** Null when the vault cannot be opened (no MASTER_KEY): then no CRM is used. */
  readonly vault: AccountVault | null;
}

interface Change {
  readonly actor: string;
  readonly correlationId: string;
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

/** The vault entry holding the workspace's key for the CRM. */
export function crmKeySecretOf(provider: CrmProvider): string {
  const [secret] = adapterRegistry.find(provider)?.secrets ?? [];
  if (secret === undefined) throw new AppError(CORE_ERRORS.notFound, { details: { provider } });
  return secret;
}

async function maskedKey(vault: AccountVault | null, provider: CrmProvider) {
  if (vault === null) return null;
  try {
    return (await vault.describe(crmKeySecretOf(provider))).masked;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function crmStates(account: CrmAccount): Promise<CrmProviderState[]> {
  const { enabled } = await account.settings.value(crmSection);
  return await Promise.all(
    CRM_PROVIDERS.map(async (provider) => {
      const key = await maskedKey(account.vault, provider);
      const on = enabled.includes(provider);
      return {
        provider,
        name: adapterRegistry.find(provider)?.name ?? provider,
        enabled: on,
        key,
        ready: on && key !== null,
      };
    }),
  );
}

/** Saves (or replaces) the workspace's key for the CRM. */
export async function saveCrmKey(
  vault: AccountVault,
  provider: CrmProvider,
  key: string,
  change: Change,
): Promise<void> {
  const secret = crmKeySecretOf(provider);
  try {
    await vault.replace(secret, key, change);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await vault.put(secret, key, change);
  }
}

export async function removeCrmKey(
  vault: AccountVault,
  provider: CrmProvider,
  change: Change,
): Promise<void> {
  try {
    await vault.delete(crmKeySecretOf(provider), change);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** The CRM's adapter when the workspace turned it on and saved its key; null otherwise. */
export async function crmAdapterOf(
  account: CrmAccount,
  provider: CrmProvider,
): Promise<CrmAdapter | null> {
  const settings = await account.settings.value(crmSection);
  if (!settings.enabled.includes(provider) || account.vault === null) return null;
  let apiKey: string;
  try {
    apiKey = (await account.vault.get(crmKeySecretOf(provider))).reveal();
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  return adapterRegistry.create("crm", provider, {
    config: settings[provider],
    apiKey,
    fetch: crmFetch,
  });
}

/** As `crmAdapterOf`, refusing with `crm.not_enabled` (and what is missing) when it is not used. */
export async function readyCrmAdapter(
  account: CrmAccount,
  provider: CrmProvider,
): Promise<CrmAdapter> {
  const adapter = await crmAdapterOf(account, provider);
  if (adapter !== null) return adapter;
  const { enabled } = await account.settings.value(crmSection);
  throw new AppError(CRM_FEATURE_ERRORS.notEnabled, {
    details: { provider, missing: enabled.includes(provider) ? "key" : "enabled" },
  });
}
