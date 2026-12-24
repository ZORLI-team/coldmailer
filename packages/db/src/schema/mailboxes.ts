/**
 * Mailboxes (F-018, built by T-023): the mailboxes a workspace sends from,
 * connected through a provider app's OAuth flow (Google) or with
 * SMTP and IMAP credentials. One address is connected in at most one
 * workspace at a time (the unique index over connected addresses). Who owns
 * a mailbox and whether it is private or shared lives in `resource_scopes`;
 * its tokens and passwords live in the vault, never here.
 */
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
// `microsoft` only on rows stored before CR-146; nothing writes it any more.
const PROVIDERS = ["google", "microsoft", "smtp"] as const;
export type MailboxProvider = (typeof PROVIDERS)[number];

const APP_SCOPES = ["workspace", "instance"] as const;
const CREDENTIAL_KINDS = ["oauth", "password"] as const;
export type MailboxCredentialKind = (typeof CREDENTIAL_KINDS)[number];

export const mailboxes = sqliteTable(
  "mailboxes",
  {
    ...scopeColumns(),
    /** An `mbx_` id. */
    id: text("id").primaryKey(),
    /** The address, lower case. */
    address: text("address").notNull(),
    /** The name the provider gave the account, when it gave one. */
    displayName: text("display_name"),
    provider: text("provider", { enum: PROVIDERS }).notNull(),
    /** The provider app that issued the tokens (AC-F018-1); null for SMTP and IMAP. */
    providerAppId: text("provider_app_id"),
    /** Whether that app is the workspace's own or the instance's. */
    providerAppScope: text("provider_app_scope", { enum: APP_SCOPES }),
    /** BuildBase user id of who connected (or last reconnected) it. */
    connectedBy: text("connected_by").notNull(),
    connectedAt: integer("connected_at").notNull(),
    /** Set when the mailbox is removed; its address may then be connected again anywhere. */
    removedAt: integer("removed_at"),
    /**
     * The coordinator's last health, written on `mailbox.health_changed`, so
     * listing mailboxes need not wake each coordinator (CR-123, PERF-6); null
     * until the first change.
     */
    health: text("health", { enum: ["healthy", "degraded", "reconnect_needed", "stopped"] }),
  },
  (table) => [
    uniqueIndex("mailboxes_connected_address")
      .on(table.address)
      .where(sql`${table.removedAt} is null`),
    index("mailboxes_workspace_address").on(table.workspaceId, table.address),
    index("mailboxes_workspace_app").on(table.workspaceId, table.providerAppId),
  ],
);

/**
 * How a mailbox signs in: OAuth (the scopes granted; the tokens are vault
 * entries `mailbox.<id>.access_token` and `.refresh_token`) or a password
 * (the SMTP and IMAP servers; the password is the vault entry
 * `mailbox.<id>.password`). Deleted when the mailbox is removed.
 */
export const mailboxCredentials = sqliteTable(
  "mailbox_credentials",
  {
    ...scopeColumns(),
    mailboxId: text("mailbox_id").primaryKey(),
    kind: text("kind", { enum: CREDENTIAL_KINDS }).notNull(),
    providerAppId: text("provider_app_id"),
    /** OAuth: the scopes the person granted. */
    scopes: text("scopes", { mode: "json" }).$type<string[]>(),
    /** SMTP and IMAP: the sign-in name and the servers (ports 465 or 587, and 993). */
    username: text("username"),
    smtpHost: text("smtp_host"),
    smtpPort: integer("smtp_port"),
    imapHost: text("imap_host"),
    imapPort: integer("imap_port"),
  },
  (table) => [index("mailbox_credentials_workspace").on(table.workspaceId, table.mailboxId)],
);

/**
 * The mailboxes connected through an instance provider app, kept under the
 * instance (workspace_id null) so the instance admin's view of the app can
 * count them across every workspace (AC-F017-4).
 */
export const mailboxAppLinks = sqliteTable(
  "mailbox_app_links",
  {
    ...scopeColumns(),
    providerAppId: text("provider_app_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The workspace the mailbox belongs to. */
    mailboxWorkspaceId: text("mailbox_workspace_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.providerAppId, table.mailboxId] }),
    index("mailbox_app_links_workspace_app").on(table.workspaceId, table.providerAppId),
  ],
);

/** A merge tag someone added to a mailbox: `{{sender_<name>}}`. */
export interface SenderTagRow {
  name: string;
  value: string;
}

/** A mailbox's own bounce limits (CR-183); a null one follows the workspace's `sending` setting. */
export const mailboxBounceLimits = sqliteTable(
  "mailbox_bounce_limits",
  {
    ...scopeColumns(),
    mailboxId: text("mailbox_id").primaryKey(),
    /** A share of sends, 0 to 1. */
    pauseRate: real("pause_rate"),
    pauseMin: integer("pause_min"),
    /** BuildBase user id of who last saved it. */
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [index("mailbox_bounce_limits_workspace").on(table.workspaceId, table.mailboxId)],
);

/** What a mailbox's `{{sender_...}}` tags say (CR-164); a blank field is stored as null. */
export const mailboxSenderDetails = sqliteTable(
  "mailbox_sender_details",
  {
    ...scopeColumns(),
    mailboxId: text("mailbox_id").primaryKey(),
    /** The sender's name; null uses the mailbox's display name. */
    name: text("name"),
    title: text("title"),
    phone: text("phone"),
    bookingLink: text("booking_link"),
    tags: text("tags", { mode: "json" }).$type<SenderTagRow[]>().notNull(),
    /** BuildBase user id of who last saved it. */
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [index("mailbox_sender_details_workspace").on(table.workspaceId, table.mailboxId)],
);
