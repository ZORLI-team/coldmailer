/**
 * The outside finders and verifiers of a workspace (AC-F039-2): which ones
 * it may run (turned on in its `contact_finding` settings AND holding its
 * own key in the workspace vault), saving or forgetting that key, and the
 * adapter to ask, or null when none is ready. Nothing outside is called
 * unless both hold.
 */
import { adapterRegistry } from "@ce/adapters";
import type { FinderAdapter } from "@ce/adapters/finders";
import type { VerifierAdapter } from "@ce/adapters/verifiers";
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import type { AccountSettings } from "../../../platform/settings/index.ts";
import type { AccountVault } from "../../../platform/vault/index.ts";
import { CONTACT_ERRORS } from "../errors.ts";
import { contactsFetch } from "./network.ts";
import {
  CONTACT_PROVIDERS,
  contactFindingSection,
  FINDER_PROVIDERS,
  VERIFIER_PROVIDERS,
  type ContactFindingSettings,
  type ContactProvider,
} from "./section.ts";

export interface ProviderState {
  readonly provider: ContactProvider;
  readonly kind: "finder" | "verifier";
  readonly name: string;
  /** Listed in the workspace's `contact_finding` settings. */
  readonly enabled: boolean;
  /** The workspace's key, masked; null when none is saved. */
  readonly key: string | null;
  /** True when it may run: enabled and a key is saved. */
  readonly ready: boolean;
}

export interface ContactAccount {
  readonly settings: AccountSettings;
  /** The workspace's vault; null when it cannot be opened (no MASTER_KEY), so no provider runs. */
  readonly vault: AccountVault | null;
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

const kindOf = (provider: ContactProvider) =>
  FINDER_PROVIDERS.some((each) => each === provider) ? ("finder" as const) : ("verifier" as const);

export function providerOf(value: string): ContactProvider {
  const provider = CONTACT_PROVIDERS.find((each) => each === value);
  if (provider === undefined) throw new AppError(CONTACT_ERRORS.providerUnknown);
  return provider;
}

/** The vault entry holding the workspace's key for the provider. */
export function keySecretOf(provider: ContactProvider): string {
  const [secret] = adapterRegistry.find(provider)?.secrets ?? [];
  if (secret === undefined) throw new AppError(CONTACT_ERRORS.providerUnknown);
  return secret;
}

async function maskedKey(vault: AccountVault | null, provider: ContactProvider) {
  if (vault === null) return null;
  try {
    return (await vault.describe(keySecretOf(provider))).masked;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

function enabledIn(settings: ContactFindingSettings, provider: ContactProvider): boolean {
  return (
    settings.finders.some((each) => each === provider) ||
    settings.verifiers.some((each) => each === provider)
  );
}

export async function providerStates(account: ContactAccount): Promise<ProviderState[]> {
  const settings = await account.settings.value(contactFindingSection);
  return await Promise.all(
    CONTACT_PROVIDERS.map(async (provider) => {
      const key = await maskedKey(account.vault, provider);
      const enabled = enabledIn(settings, provider);
      return {
        provider,
        kind: kindOf(provider),
        name: adapterRegistry.find(provider)?.name ?? provider,
        enabled,
        key,
        ready: enabled && key !== null,
      };
    }),
  );
}

/** Saves (or replaces) the workspace's key for the provider. */
export async function saveKey(
  vault: AccountVault,
  provider: ContactProvider,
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
  provider: ContactProvider,
  change: { actor: string; correlationId: string },
): Promise<void> {
  try {
    await vault.delete(keySecretOf(provider), change);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** The key of the first provider in `listed` that has one, or null. */
async function firstKeyed<Provider extends ContactProvider>(
  vault: AccountVault | null,
  listed: readonly Provider[],
): Promise<{ provider: Provider; apiKey: string } | null> {
  if (vault === null) return null;
  for (const provider of listed) {
    try {
      return { provider, apiKey: (await vault.get(keySecretOf(provider))).reveal() };
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
  return null;
}

export interface ReadyFinder {
  readonly provider: string;
  readonly adapter: FinderAdapter;
}

export interface ReadyVerifier {
  readonly provider: string;
  readonly adapter: VerifierAdapter;
}

/** The workspace's first ready finder, or null: none turned on, or none with a key. */
export async function readyFinder(
  account: ContactAccount,
  settings: ContactFindingSettings,
): Promise<ReadyFinder | null> {
  const listed = FINDER_PROVIDERS.filter((each) => settings.finders.includes(each));
  const keyed = await firstKeyed(account.vault, listed);
  if (keyed === null) return null;
  const adapter = adapterRegistry.create("finder", keyed.provider, {
    config: {},
    apiKey: keyed.apiKey,
    fetch: contactsFetch,
  });
  return { provider: keyed.provider, adapter };
}

/** The workspace's first ready verifier, or null: none turned on, or none with a key. */
export async function readyVerifier(
  account: ContactAccount,
  settings: ContactFindingSettings,
): Promise<ReadyVerifier | null> {
  const listed = VERIFIER_PROVIDERS.filter((each) => settings.verifiers.includes(each));
  const keyed = await firstKeyed(account.vault, listed);
  if (keyed === null) return null;
  const adapter = adapterRegistry.create("verifier", keyed.provider, {
    config: {},
    apiKey: keyed.apiKey,
    fetch: contactsFetch,
  });
  return { provider: keyed.provider, adapter };
}

/**
 * The provider `make` answers, or null when the vault cannot be read (a
 * missing or wrong MASTER_KEY): contact finding then goes on with the
 * built-in checks alone and says why in the log.
 */
export async function orNone<Ready>(
  make: () => Promise<Ready | null>,
  logger: { warn(message: string, fields: Record<string, unknown>): void },
): Promise<Ready | null> {
  try {
    return await make();
  } catch (error) {
    logger.warn("outside provider not used", { code: toAppError(error).code });
    return null;
  }
}
