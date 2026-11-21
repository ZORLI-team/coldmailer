/** Handler idempotency: a handler records `(event_id, handler)` in the same batch as its changes. */
import { index, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const processedEvents = sqliteTable(
  "processed_events",
  {
    eventId: text("event_id").notNull(),
    handler: text("handler").notNull(),
    ...scopeColumns(),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.handler] }),
    index("processed_events_workspace_created").on(table.workspaceId, table.createdAt),
  ],
);
