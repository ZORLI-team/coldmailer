/**
 * A provider app as the API answers it: its details without the secret
 * (only the vault's masked form), the redirect URI to register with the
 * provider, and its health (AC-F017-2, AC-F017-4).
 */
import { PROVIDER_APP_FAILURE_WINDOW_HOURS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import type { SecretMetadata } from "../../platform/vault/index.ts";
import { healthStatus, isUsable, secretExpiresInDays, type HealthStatus } from "./health.ts";
import { secretNameOf, timeToDay } from "./model.ts";
import { countRefreshFailures, type ProviderAppRow } from "./store.ts";
import type { MailboxCounters } from "./usage.ts";

const MS_PER_HOUR = 60 * 60 * 1000;

export interface ProviderAppView {
  id: Id<"app">;
  provider: ProviderAppRow["provider"];
  name: string;
  /** `workspace`: this workspace's own app; `instance`: every workspace may use it. */
  scope: "workspace" | "instance";
  clientId: string;
  /** The client secret's masked form, such as `••••4f2a`; empty when it is missing. */
  secretMasked: string;
  audience: ProviderAppRow["audience"];
  publishingStatus: ProviderAppRow["publishingStatus"];
  tenantId: string | null;
  pubsubTopic: string | null;
  secretExpiresOn: string | null;
  disabled: boolean;
  brokenAt: number | null;
  redirectUri: string;
  health: {
    status: HealthStatus;
    usable: boolean;
    mailboxes: number;
    refreshFailures: number;
    secretExpiresInDays: number | null;
  };
  createdAt: number;
  updatedAt: number;
}

export interface ViewContext {
  db: Database;
  now: number;
  redirectUri: string;
  mailboxes: MailboxCounters;
  /** The workspace looking; null for the instance admin's view of every workspace. */
  viewer: Id<"ws"> | null;
  /** The account's secrets, by name. */
  secrets: ReadonlyMap<string, SecretMetadata>;
}

export async function viewOf(row: ProviderAppRow, context: ViewContext): Promise<ProviderAppView> {
  const id = row.id as Id<"app">;
  const since = context.now - PROVIDER_APP_FAILURE_WINDOW_HOURS * MS_PER_HOUR;
  const status = healthStatus(row, context.now);
  return {
    id,
    provider: row.provider,
    name: row.name,
    scope: row.workspaceId === null ? "instance" : "workspace",
    clientId: row.clientId,
    secretMasked: context.secrets.get(secretNameOf(id))?.masked ?? "",
    audience: row.audience,
    publishingStatus: row.publishingStatus,
    tenantId: row.tenantId,
    pubsubTopic: row.pubsubTopic,
    secretExpiresOn: row.secretExpiresAt === null ? null : timeToDay(row.secretExpiresAt),
    disabled: row.disabledAt !== null,
    brokenAt: row.brokenAt,
    redirectUri: context.redirectUri,
    health: {
      status,
      usable: isUsable(status),
      mailboxes: await context.mailboxes.count(context.db, id, context.viewer),
      refreshFailures: await countRefreshFailures(context.db, row, since),
      secretExpiresInDays: secretExpiresInDays(row, context.now),
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
