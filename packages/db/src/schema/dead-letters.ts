/**
 * Messages a handler could not process (F-005): kept with the handler, error,
 * attempts and times, and replayable with the original event id.
 */
import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const deadLetters = sqliteTable(
  "dead_letters",
  {
    eventId: text("event_id").notNull(),
    handler: text("handler").notNull(),
    ...scopeColumns(),
    eventType: text("event_type"),
    errorCode: text("error_code").notNull(),
    /** A masked, safe message: never a body, token or address. */
    errorMessage: text("error_message").notNull(),
    attempts: integer("attempts").notNull(),
    firstFailedAt: integer("first_failed_at").notNull(),
    lastFailedAt: integer("last_failed_at").notNull(),
    /** The original event envelope (ids only), for replay. */
    message: text("message", { mode: "json" }),
    replayedAt: integer("replayed_at"),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.handler] }),
    index("dead_letters_workspace_created").on(table.workspaceId, table.createdAt),
    index("dead_letters_unreplayed")
      .on(table.createdAt)
      .where(sql`${table.replayedAt} is null`),
  ],
);
