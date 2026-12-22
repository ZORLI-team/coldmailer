/**
 * Provider apps (F-017, built by T-021): the Google OAuth app
 * registrations mailboxes connect through. Microsoft apps were supported until
 * CR-146: their rows, audiences and columns stay (migrations are append-only),
 * and nothing writes them any more. `workspace_id` is the workspace
 * that owns the app, or null for an instance app every workspace may use.
 * The client secret lives in the vault, never here. Health comes from
 * `disabled_at` (an admin turned it off), `broken_at` (the provider refused
 * the app's own credentials), Google's publishing status and
 * the refresh failures recorded below.
 */
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const PROVIDERS = ["google", "microsoft"] as const;
export type ProviderAppProvider = (typeof PROVIDERS)[number];

/** Google: `internal` or `external`; Microsoft: `single_tenant` or `multi_tenant`. */
const AUDIENCES = ["internal", "external", "single_tenant", "multi_tenant"] as const;
export type ProviderAppAudience = (typeof AUDIENCES)[number];

/** A Google External app is in `testing` (sign-ins end after 7 days) or in `production`. */
const PUBLISHING_STATUSES = ["testing", "production"] as const;
export type ProviderAppPublishingStatus = (typeof PUBLISHING_STATUSES)[number];

export const providerApps = sqliteTable(
  "provider_apps",
  {
    ...scopeColumns(),
    /** An `app_` id. */
    id: text("id").primaryKey(),
    provider: text("provider", { enum: PROVIDERS }).notNull(),
    /** What members pick the app by; unique within its workspace (or the instance). */
    name: text("name").notNull(),
    clientId: text("client_id").notNull(),
    audience: text("audience", { enum: AUDIENCES }).notNull(),
    publishingStatus: text("publishing_status", { enum: PUBLISHING_STATUSES }),
    /** Microsoft single-tenant apps: the directory (tenant) id. */
    tenantId: text("tenant_id"),
    /** Google, optional: `projects/<project>/topics/<topic>` for Gmail push. */
    pubsubTopic: text("pubsub_topic"),
    /** Microsoft: when the client secret expires (epoch ms), if the admin entered it. */
    secretExpiresAt: integer("secret_expires_at"),
    /** Goes up each time an admin saves a new client id or secret; a break is reported once per version. */
    credentialsVersion: integer("credentials_version").notNull().default(1),
    disabledAt: integer("disabled_at"),
    brokenAt: integer("broken_at"),
    /** BuildBase user ids of who added it and who changed it last. */
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [
    uniqueIndex("provider_apps_workspace_unique_name").on(table.workspaceId, table.name),
    uniqueIndex("provider_apps_instance_unique_name")
      .on(table.name)
      .where(sql`${table.workspaceId} is null`),
  ],
);

/**
 * One failed token refresh of a mailbox under a provider app (a 429, 5xx or
 * timeout; docs/REFERENCE.md, Token lifecycle), recorded by the mailbox
 * coordinator (T-022) under the app's own scope, so the app's health can
 * count the failures of PROVIDER_APP_FAILURE_WINDOW_HOURS.
 */
export const providerAppRefreshFailures = sqliteTable(
  "provider_app_refresh_failures",
  {
    ...scopeColumns(),
    providerAppId: text("provider_app_id").notNull(),
    /** The `mbx_` id of the mailbox whose refresh failed. */
    mailboxId: text("mailbox_id").notNull(),
    failedAt: integer("failed_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.providerAppId, table.mailboxId, table.failedAt] }),
    index("provider_app_refresh_failures_workspace_app").on(
      table.workspaceId,
      table.providerAppId,
      table.failedAt,
    ),
  ],
);
