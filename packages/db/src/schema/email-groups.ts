/**
 * First emails approved together (CR-185).
 *
 * - `email_groups`: up to EMAIL_GROUP_MAX first emails of one campaign,
 *   written with the same version of the instructions, every one of which
 *   passed every check. A person reads the sample and approves the rest at
 *   once. One group of a campaign and version is read at a time.
 * - `email_group_items`: the emails in it, in a random order; the first
 *   ones by `position` that are still in the group are its sample, so one
 *   that leaves is replaced by the next. What became of an email is read
 *   from its decision (`angle_reviews`), never copied here.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const emailGroups = sqliteTable(
  "email_groups",
  {
    ...scopeColumns(),
    id: text("id").primaryKey(),
    campaignId: text("campaign_id").notNull(),
    personaId: text("persona_id").notNull(),
    /** What the emails were written with (`angles.prompt_version`). */
    writtenWith: text("written_with").notNull(),
    /**
     * `reading` the sample; `approving` the rest, then `approved`; `stopped`
     * by a rejection or a person, and perhaps `sent_back` to be rewritten;
     * `undoing`, then `undone`.
     */
    status: text("status", {
      enum: ["reading", "approving", "approved", "stopped", "sent_back", "undoing", "undone"],
    }).notNull(),
    sampleSize: integer("sample_size").notNull(),
    /** Why it stopped (`rejected`, `by_person`, `campaign`), or null, and the person's words. */
    stopReason: text("stop_reason", { enum: ["rejected", "by_person", "campaign"] }),
    note: text("note"),
    startedBy: text("started_by").notNull(),
    /** Who approved the rest, sent it back or undid it last. */
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
  },
  (table) => [
    index("email_groups_workspace_created").on(table.workspaceId, table.createdAt),
    uniqueIndex("email_groups_reading")
      .on(table.workspaceId, table.campaignId, table.writtenWith)
      .where(sql`${table.status} = 'reading'`),
  ],
);

export const emailGroupItems = sqliteTable(
  "email_group_items",
  {
    ...scopeColumns(),
    groupId: text("group_id").notNull(),
    contactId: text("contact_id").notNull(),
    runId: text("run_id").notNull(),
    /** Its place in the group's random order, from 0. */
    position: integer("position").notNull(),
    /** The version of the email the group was made with (`angles.written_at`). */
    writtenAt: integer("written_at").notNull(),
    /** The error code that kept it from being approved with the group, or null. */
    leftReason: text("left_reason"),
  },
  (table) => [
    uniqueIndex("email_group_items_contact").on(
      table.workspaceId,
      table.groupId,
      table.contactId,
      table.runId,
    ),
    index("email_group_items_email").on(table.workspaceId, table.contactId, table.runId),
  ],
);
