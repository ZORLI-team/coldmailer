/**
 * The provider app a mailbox signs in through (F-017): the workspace's own,
 * else the instance's; it must be usable (not disabled, Broken or with an
 * expired secret), its provider must have a connector, and its client
 * secret is read from the vault of the app's account.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { findApp, healthStatus, isUsable, secretNameOf } from "../../provider-apps/index.ts";
import type { ProviderAppRow } from "../../provider-apps/index.ts";
import type { OAuthProvider } from "../../../objects/mailbox-coordinator/refresher.ts";
import type { MailboxesContext } from "../context.ts";
import { MAILBOX_ERRORS } from "../errors.ts";
import type { OAuthConnector } from "./connector.ts";

export interface UsableApp {
  readonly row: ProviderAppRow;
  readonly id: Id<"app">;
  readonly provider: OAuthProvider;
  readonly scope: "workspace" | "instance";
  readonly connector: OAuthConnector;
}

/** The app `id` the workspace may use, ready to connect through; 404, 422 or 503 otherwise. */
export async function usableApp(
  context: MailboxesContext,
  workspaceId: Id<"ws">,
  id: Id<"app">,
): Promise<UsableApp> {
  const { db } = context.runtime;
  const own = await findApp(db, workspaceId, id);
  const row = own ?? (await findApp(db, null, id));
  if (row === null) throw new AppError(CORE_ERRORS.notFound, { details: { providerAppId: id } });
  if (!isUsable(healthStatus(row, context.runtime.now())))
    throw new AppError(MAILBOX_ERRORS.providerAppUnusable, { details: { providerAppId: id } });
  const connector = context.connectors.get(row.provider);
  if (connector === null)
    throw new AppError(MAILBOX_ERRORS.providerUnavailable, {
      details: { provider: row.provider },
    });
  return {
    row,
    id,
    provider: row.provider,
    scope: own === null ? "instance" : "workspace",
    connector,
  };
}

/** The app's client secret, from the vault of the workspace or the instance. */
export async function clientSecretOf(
  context: MailboxesContext,
  app: Pick<UsableApp, "id" | "scope">,
  workspaceId: Id<"ws">,
): Promise<string> {
  const vault =
    app.scope === "instance"
      ? context.vault.forInstance()
      : context.vault.forWorkspace(workspaceId);
  return (await vault.get(secretNameOf(app.id))).reveal();
}
