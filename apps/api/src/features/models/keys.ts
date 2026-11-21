/**
 * Provider keys (D-024: entered in settings, kept in the vault): one per
 * provider in the workspace's vault and one in the instance's, as
 * `models.key.<provider>`. They are never answered back, only masked. A call
 * reads the key its profile's key source names.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { MODEL_ERRORS, type ModelKeySource } from "@ce/core/models";
import type { AccountVault } from "../../platform/vault/index.ts";
import type { ModelsChange, ModelsContext } from "./context.ts";

/** A key's account: a workspace, or (null) the instance. */
export type KeyAccount = Id<"ws"> | null;

export function keyNameOf(provider: string): string {
  return `models.key.${provider.replace(/-/g, "_")}`;
}

function vaultOf(context: ModelsContext, account: KeyAccount): AccountVault {
  return account === null ? context.vault.forInstance() : context.vault.forWorkspace(account);
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

/** The masked key of each provider that has one in `account`. */
export async function savedKeys(
  context: ModelsContext,
  account: KeyAccount,
): Promise<Map<string, string>> {
  const prefix = "models.key.";
  const saved = await vaultOf(context, account).list();
  return new Map(
    saved
      .filter((secret) => secret.name.startsWith(prefix))
      .map((secret) => [secret.name, secret.masked]),
  );
}

export async function saveKey(
  context: ModelsContext,
  account: KeyAccount,
  provider: string,
  key: string,
  change: ModelsChange,
): Promise<string> {
  const vault = vaultOf(context, account);
  const name = keyNameOf(provider);
  const who = { actor: change.actor, correlationId: change.correlationId };
  try {
    return (await vault.replace(name, key, who)).masked;
  } catch (error) {
    if (!isNotFound(error)) throw error;
    return (await vault.put(name, key, who)).masked;
  }
}

export async function forgetKey(
  context: ModelsContext,
  account: KeyAccount,
  provider: string,
  change: ModelsChange,
): Promise<void> {
  try {
    await vaultOf(context, account).delete(keyNameOf(provider), {
      actor: change.actor,
      correlationId: change.correlationId,
    });
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/**
 * The key a call uses: the workspace's or the instance's. The platform
 * needs none through the Worker's Workers AI binding; without the binding
 * it is the Cloudflare API token the instance saved as its key, if any.
 */
export async function keyFor(
  context: ModelsContext,
  workspaceId: Id<"ws">,
  provider: string,
  source: ModelKeySource,
): Promise<string | null> {
  if (source === "platform") {
    if (context.binding !== null) return null;
    try {
      return (await vaultOf(context, null).get(keyNameOf(provider))).reveal();
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }
  const account = source === "workspace" ? workspaceId : null;
  try {
    return (await vaultOf(context, account).get(keyNameOf(provider))).reveal();
  } catch (error) {
    if (isNotFound(error))
      throw new AppError(MODEL_ERRORS.keyMissing, {
        details: { provider, keySource: source },
        cause: error,
      });
    throw error;
  }
}
