/**
 * Editing a provider app (AC-F017-1): its details, a new client secret
 * (replaced in the vault, audited there) and disabling or enabling it. New
 * credentials (a client id or secret) clear a `broken` mark: the admin fixed
 * what the provider refused. Each change is audited without the secret.
 * The vault is written before the app's row; when the row then cannot be
 * written, the vault is put back as it was (CR-139), so a new secret never
 * sits beside the old client id.
 */
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { eq, providerApps } from "@ce/db";
import type { AccountVault, SecretMetadata } from "../../platform/vault/index.ts";
import { nameTakenOr } from "./add.ts";
import {
  auditEntry,
  auditSnapshot,
  vaultOf,
  type Change,
  type ProviderAppsContext,
} from "./context.ts";
import { PROVIDER_APP_ERRORS } from "./errors.ts";
import { assertFields, secretNameOf, type Account, type ProviderAppFields } from "./model.ts";
import { findApp, listApps, repositoryOf, type ProviderAppRow } from "./store.ts";

export type ProviderAppChanges = Partial<Omit<ProviderAppFields, "provider">> & {
  clientSecret?: string;
  disabled?: boolean;
};

function fieldsOf(row: ProviderAppRow): ProviderAppFields {
  const { provider, name, clientId, audience, publishingStatus, tenantId, pubsubTopic } = row;
  const { secretExpiresAt } = row;
  return {
    provider,
    name,
    clientId,
    audience,
    publishingStatus,
    tenantId,
    pubsubTopic,
    secretExpiresAt,
  };
}

function merged(row: ProviderAppRow, changes: ProviderAppChanges): ProviderAppFields {
  const fields = fieldsOf(row);
  const next: ProviderAppFields = { ...fields };
  for (const key of Object.keys(fields) as (keyof ProviderAppFields)[]) {
    if (key === "provider") continue;
    const value = changes[key];
    if (value !== undefined) Object.assign(next, { [key]: value });
  }
  return next;
}

async function assertNameFree(
  context: ProviderAppsContext,
  account: Account,
  id: Id<"app">,
  name: string,
): Promise<void> {
  const apps = await listApps(context.runtime.db, account);
  if (apps.some((app) => app.name === name && app.id !== id))
    throw new AppError(PROVIDER_APP_ERRORS.nameTaken, { details: { name } });
}

/** The secret's masked metadata, or null when the vault has none. */
function describeSecret(vault: AccountVault, name: string): Promise<SecretMetadata | null> {
  return vault.describe(name).catch((error: unknown) => {
    if (error instanceof AppError && error.code === CORE_ERRORS.notFound.code) return null;
    throw error;
  });
}

/** Stores a new secret (or the first, if the vault lost it); otherwise keeps the current one. */
async function storeSecret(
  vault: AccountVault,
  id: Id<"app">,
  current: SecretMetadata | null,
  secret: string | undefined,
  change: Change,
): Promise<SecretMetadata | null> {
  const name = secretNameOf(id);
  if (secret === undefined) return current;
  return current === null ? vault.put(name, secret, change) : vault.replace(name, secret, change);
}

function actionOf(row: ProviderAppRow, disabled: boolean): string {
  if (disabled === (row.disabledAt !== null)) return "provider_app.changed";
  return disabled ? "provider_app.disabled" : "provider_app.enabled";
}

export async function updateApp(
  context: ProviderAppsContext,
  account: Account,
  id: Id<"app">,
  changes: ProviderAppChanges,
  change: Change,
): Promise<ProviderAppRow> {
  const { db, now } = context.runtime;
  const row = await findApp(db, account, id);
  if (row === null) throw new AppError(CORE_ERRORS.notFound, { details: { providerAppId: id } });
  const fields = merged(row, changes);
  assertFields(fields);
  if (fields.name !== row.name) await assertNameFree(context, account, id, fields.name);
  const vault = vaultOf(context, account);
  const name = secretNameOf(id);
  const before = await describeSecret(vault, name);
  const previous =
    changes.clientSecret === undefined || before === null ? null : (await vault.get(name)).reveal();
  const after = await storeSecret(vault, id, before, changes.clientSecret, change);
  const putBack = async () => {
    if (changes.clientSecret === undefined) return;
    if (previous === null) await vault.delete(name, change);
    else await vault.replace(name, previous, change);
  };
  const disabled = changes.disabled ?? row.disabledAt !== null;
  const newCredentials = changes.clientSecret !== undefined || fields.clientId !== row.clientId;
  const repository = repositoryOf(db, account);
  try {
    const [[updated]] = await db.batch([
      repository.update(
        providerApps,
        {
          ...fields,
          disabledAt: disabled ? (row.disabledAt ?? now()) : null,
          brokenAt: newCredentials ? null : row.brokenAt,
          credentialsVersion: row.credentialsVersion + (newCredentials ? 1 : 0),
          updatedBy: change.actor,
        },
        eq(providerApps.id, id),
      ),
      auditEntry(
        repository,
        change,
        actionOf(row, disabled),
        id,
        auditSnapshot(fieldsOf(row), before?.masked ?? "", row.disabledAt !== null),
        auditSnapshot(fields, after?.masked ?? "", disabled),
      ),
    ]);
    if (updated === undefined)
      throw new AppError(CORE_ERRORS.notFound, { details: { providerAppId: id } });
    return updated;
  } catch (error) {
    await putBack().catch((cleanup: unknown) => {
      context.logger.error("provider app secret not put back", {
        providerAppId: id,
        code: toAppError(cleanup).code,
      });
    });
    throw nameTakenOr(error, fields.name);
  }
}
