/**
 * The provider apps a workspace sees (AC-F017-3): its own apps first, then
 * the instance's, each by name, so members pick by name when several exist.
 * The instance admin's list holds the instance's apps alone.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { SecretMetadata } from "../../platform/vault/index.ts";
import { vaultOf, type ProviderAppsContext } from "./context.ts";
import type { Account } from "./model.ts";
import { accountOfRow, listApps, type ProviderAppRow } from "./store.ts";
import { viewOf, type ProviderAppView } from "./view.ts";

async function secretsOf(context: ProviderAppsContext, account: Account) {
  const secrets: SecretMetadata[] = await vaultOf(context, account).list();
  return new Map(secrets.map((secret) => [secret.name, secret]));
}

async function viewsOf(
  context: ProviderAppsContext,
  account: Account,
  rows: readonly ProviderAppRow[],
  viewer: Id<"ws"> | null,
): Promise<ProviderAppView[]> {
  if (rows.length === 0) return [];
  const { db } = context.runtime;
  const shared = {
    db,
    now: context.runtime.now(),
    redirectUri: context.redirectUri,
    mailboxes: context.mailboxes,
    viewer,
    secrets: await secretsOf(context, account),
  };
  return Promise.all(rows.map((row) => viewOf(row, shared)));
}

/** The workspace's own apps, then the instance's. */
export async function listForWorkspace(
  context: ProviderAppsContext,
  workspaceId: Id<"ws">,
): Promise<ProviderAppView[]> {
  const { db } = context.runtime;
  const [own, instance] = await Promise.all([listApps(db, workspaceId), listApps(db, null)]);
  return [
    ...(await viewsOf(context, workspaceId, own, workspaceId)),
    ...(await viewsOf(context, null, instance, workspaceId)),
  ];
}

/** The instance's apps, for the instance admin; mailboxes are counted in every workspace. */
export async function listForInstance(context: ProviderAppsContext): Promise<ProviderAppView[]> {
  return viewsOf(context, null, await listApps(context.runtime.db, null), null);
}

/** One app as the account's list shows it. */
export async function viewOne(
  context: ProviderAppsContext,
  row: ProviderAppRow,
  viewer: Id<"ws"> | null,
): Promise<ProviderAppView> {
  const [view] = await viewsOf(context, accountOfRow(row), [row], viewer);
  if (view === undefined) throw new AppError(CORE_ERRORS.unexpected);
  return view;
}
