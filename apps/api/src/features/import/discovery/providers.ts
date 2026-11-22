/**
 * Running an outside discovery provider for a workspace (AC-F036-3): it
 * runs only when the workspace listed it in its `discovery` settings AND
 * its own key for it is in the workspace vault; otherwise nothing is called
 * and the search is refused with `discovery.not_enabled`. The suggestions
 * are answered, never stored: a person imports the ones they want.
 */
import type { DiscoveredCompany } from "@ce/adapters/discovery";
import { adapterRegistry } from "@ce/adapters";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { AccountSettings } from "../../../platform/settings/index.ts";
import type { AccountVault } from "../../../platform/vault/index.ts";
import { IMPORT_ERRORS } from "../errors.ts";
import { discoveryFetch } from "./network.ts";
import { DISCOVERY_PROVIDERS, discoverySection, type DiscoveryProvider } from "./section.ts";

export interface ProviderState {
  readonly provider: DiscoveryProvider;
  readonly name: string;
  /** Listed in the workspace's `discovery` settings. */
  readonly enabled: boolean;
  /** The workspace's key, masked; null when none is saved. */
  readonly key: string | null;
  /** True when it may run: enabled and a key is saved. */
  readonly ready: boolean;
}

export interface DiscoveryAccount {
  readonly settings: AccountSettings;
  readonly vault: AccountVault;
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

export function providerOf(value: string): DiscoveryProvider {
  const provider = DISCOVERY_PROVIDERS.find((each) => each === value);
  if (provider === undefined) throw new AppError(IMPORT_ERRORS.discoveryUnknown);
  return provider;
}

/** The vault entry holding the workspace's key for the provider. */
export function keySecretOf(provider: DiscoveryProvider): string {
  const [secret] = adapterRegistry.find(provider)?.secrets ?? [];
  if (secret === undefined) throw new AppError(IMPORT_ERRORS.discoveryUnknown);
  return secret;
}

async function maskedKey(vault: AccountVault, provider: DiscoveryProvider) {
  try {
    return (await vault.describe(keySecretOf(provider))).masked;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function providerStates(account: DiscoveryAccount): Promise<ProviderState[]> {
  const { enabled } = await account.settings.value(discoverySection);
  return await Promise.all(
    DISCOVERY_PROVIDERS.map(async (provider) => {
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

/** Saves (or replaces) the workspace's key for the provider. */
export async function saveKey(
  vault: AccountVault,
  provider: DiscoveryProvider,
  key: string,
  change: { actor: string; correlationId: string },
): Promise<void> {
  const secret = keySecretOf(provider);
  try {
    await vault.replace(secret, key, change);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await vault.put(secret, key, change);
  }
}

export async function removeKey(
  vault: AccountVault,
  provider: DiscoveryProvider,
  change: { actor: string; correlationId: string },
): Promise<void> {
  try {
    await vault.delete(keySecretOf(provider), change);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** Asks the provider for companies; refuses unless it is enabled and has the workspace's key. */
export async function discover(
  account: DiscoveryAccount,
  provider: DiscoveryProvider,
  query: { text: string; limit: number },
): Promise<readonly DiscoveredCompany[]> {
  const { enabled } = await account.settings.value(discoverySection);
  if (!enabled.includes(provider))
    throw new AppError(IMPORT_ERRORS.discoveryOff, { details: { provider, missing: "enabled" } });
  let apiKey: string;
  try {
    apiKey = (await account.vault.get(keySecretOf(provider))).reveal();
  } catch (error) {
    if (!isNotFound(error)) throw error;
    throw new AppError(IMPORT_ERRORS.discoveryOff, { details: { provider, missing: "key" } });
  }
  const adapter = adapterRegistry.create("discovery", provider, {
    config: {},
    apiKey,
    fetch: discoveryFetch,
  });
  return await adapter.search(query);
}
