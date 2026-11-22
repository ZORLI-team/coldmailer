/**
 * What a member may connect through (AC-F017-3, F-018): the usable provider
 * apps, the workspace's own first and then the instance's, each by name so
 * members pick by name when several exist; whether this server can connect
 * each kind of mailbox (its adapter is installed); and the accepted ports.
 */
import { IMAP_PORTS, SMTP_PORTS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { healthStatus, isUsable } from "../provider-apps/index.ts";
import { listApps, type ProviderAppRow } from "../provider-apps/store.ts";
import type { MailboxesContext } from "./context.ts";

export interface ConnectOptions {
  apps: {
    id: Id<"app">;
    name: string;
    provider: "google" | "microsoft";
    scope: "workspace" | "instance";
  }[];
  available: { google: boolean; microsoft: boolean; smtp: boolean };
  smtpPorts: number[];
  imapPorts: number[];
}

export async function connectOptions(
  context: MailboxesContext,
  workspaceId: Id<"ws">,
): Promise<ConnectOptions> {
  const { db, now } = context.runtime;
  const [own, instance] = await Promise.all([listApps(db, workspaceId), listApps(db, null)]);
  const time = now();
  const usable = (row: ProviderAppRow) => isUsable(healthStatus(row, time));
  const view = (scope: "workspace" | "instance") => (row: ProviderAppRow) => ({
    id: row.id as Id<"app">,
    name: row.name,
    provider: row.provider,
    scope,
  });
  return {
    apps: [
      ...own.filter(usable).map(view("workspace")),
      ...instance.filter(usable).map(view("instance")),
    ],
    available: {
      google: context.connectors.get("google") !== null,
      microsoft: context.connectors.get("microsoft") !== null,
      smtp: context.testers.get() !== null,
    },
    smtpPorts: [...SMTP_PORTS],
    imapPorts: [...IMAP_PORTS],
  };
}
