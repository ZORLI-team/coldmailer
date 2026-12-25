/**
 * Meetings booked in the members' own scheduling tools (CR-158).
 *
 * - `booking_connections`: one Cal.com or Calendly account whose bookings
 *   are posted to this workspace. The secret its deliveries are signed with
 *   (`bookings.<id>.signing`), and for Calendly the token that made the
 *   subscription (`bookings.<id>.token`), are in the workspace's vault,
 *   never here.
 * - `meetings`: one row per booking by someone the workspace knows (a
 *   contact, someone enrolled, or anyone at a known company's domain).
 *   Bookings by anyone else are not kept.
 */
import { SCHEDULING_PROVIDERS } from "@ce/core/kinds";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const MEETING_STATUSES = ["booked", "cancelled"] as const;

export const bookingConnections = sqliteTable(
  "booking_connections",
  {
    ...scopeColumns(),
    /** A `bkc_` id. */
    id: text("id").primaryKey(),
    provider: text("provider", { enum: SCHEDULING_PROVIDERS }).notNull(),
    /** Whose calendar it is: typed for Cal.com, the account's name for Calendly. */
    label: text("label").notNull(),
    /** Calendly's address of the account (one connection each); null for Cal.com. */
    accountUri: text("account_uri"),
    /** Calendly's address of the webhook subscription, to end it with; null for Cal.com. */
    subscriptionUri: text("subscription_uri"),
    /** When a signed delivery last arrived (ms); null until the first. */
    lastReceivedAt: integer("last_received_at"),
    /** BuildBase user id of who added it. */
    createdBy: text("created_by").notNull(),
  },
  (table) => [
    index("booking_connections_workspace_created").on(table.workspaceId, table.createdAt),
    uniqueIndex("booking_connections_workspace_account").on(table.workspaceId, table.accountUri),
  ],
);

export const meetings = sqliteTable(
  "meetings",
  {
    ...scopeColumns(),
    /** An `mtg_` id. */
    id: text("id").primaryKey(),
    /** The `bkc_` id it came through; the connection may be gone since. */
    connectionId: text("connection_id").notNull(),
    provider: text("provider", { enum: SCHEDULING_PROVIDERS }).notNull(),
    /** The scheduling tool's own id of the booking; follows it when it is moved to another time. */
    externalId: text("external_id").notNull(),
    /** The address they booked with, lower case. */
    address: text("address").notNull(),
    /** The `ct_` and `co_` ids of who booked, when known. */
    contactId: text("contact_id"),
    companyId: text("company_id"),
    /** When it starts (ms); null when the tool did not say. */
    startsAt: integer("starts_at"),
    status: text("status", { enum: MEETING_STATUSES }).notNull(),
    bookedAt: integer("booked_at").notNull(),
    cancelledAt: integer("cancelled_at"),
  },
  (table) => [
    uniqueIndex("meetings_workspace_booking").on(
      table.workspaceId,
      table.provider,
      table.externalId,
    ),
    index("meetings_workspace_company").on(table.workspaceId, table.companyId, table.startsAt),
    index("meetings_workspace_address").on(table.workspaceId, table.address),
  ],
);
