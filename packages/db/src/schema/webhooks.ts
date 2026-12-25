/**
 * Outgoing webhooks and public API keys (F-048, built by T-061).
 *
 * - `webhook_endpoints`: where a workspace's events are posted, and which
 *   event types each endpoint takes. Its signing secret is in the
 *   workspace's vault (`webhooks.<id>`), never here.
 * - `webhook_deliveries`: one row per event and endpoint (and per replay),
 *   with the body sent (the event's ids, never content), each attempt's
 *   outcome and when it is tried next. Kept as the delivery log.
 * - `webhook_retries` (instance-scoped, workspace_id null): the deliveries
 *   waiting for another attempt, by when, so the retry job finds them across
 *   workspaces.
 * - `webhook_log_expiry` (instance-scoped, workspace_id null, T-082): for
 *   each workspace with deliveries, when its oldest delivery passes
 *   WEBHOOK_DELIVERY_RETENTION_DAYS, so the retention job finds the due
 *   workspaces without reading every workspace's log.
 * - `api_keys`: a workspace's API keys, each with one role and the
 *   permission keys that role held when the key was made. Only the key's
 *   SHA-256 hash and its first characters are kept; the key is shown once.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const ENDPOINT_STATUSES = ["active", "disabled"] as const;
const DELIVERY_STATUSES = ["pending", "retrying", "delivered", "failed"] as const;
export type WebhookEndpointStatus = (typeof ENDPOINT_STATUSES)[number];
export type WebhookDeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const webhookEndpoints = sqliteTable(
  "webhook_endpoints",
  {
    ...scopeColumns(),
    /** A `whk_` id. */
    id: text("id").primaryKey(),
    /** The https address deliveries are posted to. */
    url: text("url").notNull(),
    /** A note for people, such as what receives it. */
    description: text("description").notNull(),
    /** The event types it takes. */
    events: text("events", { mode: "json" }).$type<string[]>().notNull(),
    status: text("status", { enum: ENDPOINT_STATUSES }).notNull(),
    /** The last 4 characters of the signing secret, to tell secrets apart. */
    secretLast4: text("secret_last4").notNull(),
    /** BuildBase user id of who added it. */
    createdBy: text("created_by").notNull(),
    /** Since when every attempt has failed; null after a success (CR-139). */
    failingSince: integer("failing_since"),
    /** `failing` when it was turned off for failing WEBHOOK_OUT_MAX_HOURS; null otherwise. */
    disabledReason: text("disabled_reason", { enum: ["failing"] }),
  },
  (table) => [index("webhook_endpoints_workspace_created").on(table.workspaceId, table.createdAt)],
);

export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    ...scopeColumns(),
    /** A `dlv_` id. */
    id: text("id").primaryKey(),
    endpointId: text("endpoint_id").notNull(),
    /** The event delivered; a replay carries the same event id. */
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    /** The JSON body posted, exactly as signed. */
    body: text("body").notNull(),
    status: text("status", { enum: DELIVERY_STATUSES }).notNull(),
    attempts: integer("attempts").notNull(),
    /** The HTTP status of the last attempt; null when there was no answer. */
    responseStatus: integer("response_status"),
    /** Why the last attempt failed, as a stable code; null when it worked. */
    error: text("error"),
    lastAttemptAt: integer("last_attempt_at"),
    /** When it is tried again; null once delivered or failed. */
    nextAttemptAt: integer("next_attempt_at"),
    /** Attempts stop after this time (WEBHOOK_OUT_MAX_HOURS after it was made). */
    giveUpAt: integer("give_up_at").notNull(),
    deliveredAt: integer("delivered_at"),
    /** The delivery this one replays; null for the first. */
    replayOf: text("replay_of"),
    /** BuildBase user id of who replayed it; null for the first. */
    replayedBy: text("replayed_by"),
  },
  (table) => [
    index("webhook_deliveries_workspace_endpoint_created").on(
      table.workspaceId,
      table.endpointId,
      table.createdAt,
    ),
    index("webhook_deliveries_workspace_endpoint_id").on(
      table.workspaceId,
      table.endpointId,
      table.id,
    ),
    uniqueIndex("webhook_deliveries_workspace_event_endpoint")
      .on(table.workspaceId, table.eventId, table.endpointId)
      .where(sql`replay_of is null`),
    // The retention job (T-082) finds a workspace's oldest deliveries by when they were made.
    index("webhook_deliveries_workspace_created").on(table.workspaceId, table.createdAt),
  ],
);

export const webhookRetries = sqliteTable(
  "webhook_retries",
  {
    ...scopeColumns(),
    deliveryId: text("delivery_id").primaryKey(),
    /** The workspace the delivery belongs to. */
    deliveryWorkspaceId: text("delivery_workspace_id").notNull(),
    dueAt: integer("due_at").notNull(),
  },
  (table) => [index("webhook_retries_workspace_due").on(table.workspaceId, table.dueAt)],
);

export const webhookLogExpiry = sqliteTable(
  "webhook_log_expiry",
  {
    ...scopeColumns(),
    /** The workspace holding deliveries. */
    logWorkspaceId: text("log_workspace_id").primaryKey(),
    /** When its oldest delivery passes the retention (or later, when it has none). */
    dueAt: integer("due_at").notNull(),
  },
  (table) => [index("webhook_log_expiry_workspace_due").on(table.workspaceId, table.dueAt)],
);

export const apiKeys = sqliteTable(
  "api_keys",
  {
    ...scopeColumns(),
    /** A `key_` id; part of the key itself. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** The BuildBase role the key acts with. */
    role: text("role").notNull(),
    /** The role's permission keys when the key was made. */
    permissions: text("permissions", { mode: "json" }).$type<string[]>().notNull(),
    /** The SHA-256 hash of the key's secret part, hex. */
    secretHash: text("secret_hash").notNull(),
    /** The key's first characters, shown to tell keys apart. */
    prefix: text("prefix").notNull(),
    /** BuildBase user id of who made it. */
    createdBy: text("created_by").notNull(),
    lastUsedAt: integer("last_used_at"),
    revokedAt: integer("revoked_at"),
    revokedBy: text("revoked_by"),
  },
  (table) => [index("api_keys_workspace_created").on(table.workspaceId, table.createdAt)],
);
