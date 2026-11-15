/**
 * Adding a provider app (AC-F017-1): the client secret goes to the vault of
 * the app's account, then the app's row, its ownership row (`shared` in its
 * workspace, or `instance`), an audit entry and `provider_app.added` commit
 * in one batch. If that batch fails, the secret is taken out of the vault
 * again, so nothing is left half-added.
 */
import { PROVIDER_APPS_MAX } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import { providerApps } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { claimResource } from "../../platform/ownership/index.ts";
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

export interface NewProviderApp extends ProviderAppFields {
  clientSecret: string;
}

export const PROVIDER_APP_ADDED = "provider_app.added";

/** A unique-name failure from D1 becomes `provider_app.name_taken`. */
export function nameTakenOr(error: unknown, name: string): unknown {
  if (error instanceof AppError && error.code === CORE_ERRORS.conflict.code)
    return new AppError(PROVIDER_APP_ERRORS.nameTaken, { details: { name }, cause: error });
  return error;
}

/** Takes the secret of an app that was not added out of the vault; a failure is logged by code. */
async function forgetSecret(
  context: ProviderAppsContext,
  account: Account,
  id: Id<"app">,
  change: Change,
): Promise<void> {
  try {
    await vaultOf(context, account).delete(secretNameOf(id), change);
  } catch (error) {
    const code = error instanceof AppError ? error.code : CORE_ERRORS.unexpected.code;
    context.logger.warn("provider app secret left in the vault", { code, providerAppId: id });
  }
}

export async function addApp(
  context: ProviderAppsContext,
  account: Account,
  input: NewProviderApp,
  change: Change,
): Promise<ProviderAppRow> {
  const { clientSecret, ...fields } = input;
  assertFields(fields);
  const { runtime, logger } = context;
  const { db } = runtime;
  if ((await listApps(db, account)).length >= PROVIDER_APPS_MAX)
    throw new AppError(PROVIDER_APP_ERRORS.limitReached, { details: { max: PROVIDER_APPS_MAX } });
  const id: Id<"app"> = runtime.newId("app");
  const vault = vaultOf(context, account);
  const secret = await vault.put(secretNameOf(id), clientSecret, change);
  const repository = repositoryOf(db, account);
  const uow = repository.unitOfWork();
  uow.add(
    repository.insert(providerApps, {
      id,
      ...fields,
      createdBy: change.actor,
      updatedBy: change.actor,
    }),
  );
  uow.add(
    claimResource(db, account, {
      resourceType: "provider_app",
      resourceId: id,
      ownerId: change.actor,
      scope: account === null ? "instance" : "shared",
    }),
  );
  uow.add(
    auditEntry(
      repository,
      change,
      PROVIDER_APP_ADDED,
      id,
      null,
      auditSnapshot(fields, secret.masked, false),
    ),
  );
  const event = createEvent(
    getEvent(PROVIDER_APP_ADDED, 1),
    {
      workspaceId: account,
      correlationId: change.correlationId,
      subject: `provider_app:${id}`,
      actor: change.actor,
      payload: {
        providerAppId: id,
        provider: fields.provider,
        scope: account === null ? "instance" : "workspace",
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  try {
    await commitAndDispatch(runtime, uow, [event], logger);
  } catch (error) {
    await forgetSecret(context, account, id, change);
    throw nameTakenOr(error, fields.name);
  }
  const row = await findApp(db, account, id);
  if (row === null) throw new AppError(CORE_ERRORS.unexpected);
  return row;
}
