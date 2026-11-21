/**
 * The request bodies turned into the operations' inputs, and the answers,
 * shared by the workspace routes and the instance admin's routes.
 */
import type { z } from "@hono/zod-openapi";
import type { Id } from "@ce/core/ids";
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { addApp, type NewProviderApp } from "../add.ts";
import { viewOne } from "../list.ts";
import type { Account } from "../model.ts";
import { updateApp, type ProviderAppChanges } from "../update.ts";
import type { ProviderAppView } from "../view.ts";
import { changeOf, expiryOf, providerAppsOf } from "./context.ts";
import type { newProviderAppSchema, providerAppChangesSchema } from "./schemas.ts";

type NewBody = z.output<typeof newProviderAppSchema>;
type ChangesBody = z.output<typeof providerAppChangesSchema>;

export function newAppOf(body: NewBody): NewProviderApp {
  return {
    provider: body.provider,
    name: body.name,
    clientId: body.clientId,
    clientSecret: body.clientSecret,
    audience: body.audience,
    publishingStatus: body.publishingStatus ?? null,
    tenantId: body.tenantId ?? null,
    pubsubTopic: body.pubsubTopic ?? null,
    secretExpiresAt: expiryOf(body.secretExpiresOn ?? null),
  };
}

export function changesOf(body: ChangesBody): ProviderAppChanges {
  const { secretExpiresOn, ...rest } = body;
  const changes: ProviderAppChanges = {};
  // JSON has no undefined: a key the body leaves out is absent, not undefined.
  for (const [key, value] of Object.entries(rest)) Object.assign(changes, { [key]: value });
  if (secretExpiresOn !== undefined) changes.secretExpiresAt = expiryOf(secretExpiresOn);
  return changes;
}

/** Adds an app to `account` and answers it as `viewer`'s list shows it. */
export async function addFor(
  c: Context<AppEnv>,
  account: Account,
  body: NewBody,
): Promise<ProviderAppView> {
  const context = providerAppsOf(c);
  const row = await addApp(context, account, newAppOf(body), await changeOf(c));
  return viewOne(context, row, account);
}

/** Changes `account`'s app `id` and answers it as its list shows it. */
export async function updateFor(
  c: Context<AppEnv>,
  account: Account,
  id: Id<"app">,
  body: ChangesBody,
): Promise<ProviderAppView> {
  const context = providerAppsOf(c);
  const row = await updateApp(context, account, id, changesOf(body), await changeOf(c));
  return viewOne(context, row, account);
}
