/**
 * Older events in R2 (CR-231): one row per file. The `event_archive` job
 * moves a workspace's dispatched events out of `outbox_events` after
 * EVENT_LIVE_DAYS, up to EVENT_ARCHIVE_ROWS to a gzipped JSON Lines file,
 * and writes this row in the batch that deletes them.
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const eventArchives = sqliteTable(
  "event_archives",
  {
    /** The archive's id (`cor_`). */
    id: text("id").primaryKey(),
    ...scopeColumns(),
    /** The file in R2: `events/<workspace>/<first event>.jsonl.gz`. */
    objectKey: text("object_key").notNull(),
    events: integer("events").notNull(),
    bytes: integer("bytes").notNull(),
    /** When its oldest and newest events were recorded. */
    firstAt: integer("first_at").notNull(),
    lastAt: integer("last_at").notNull(),
    /** The smallest and largest event ids in it: ids sort by time, so they say where an event is. */
    firstEventId: text("first_event_id").notNull(),
    lastEventId: text("last_event_id").notNull(),
  },
  (table) => [
    index("event_archives_workspace_last").on(table.workspaceId, table.lastAt, table.id),
    index("event_archives_workspace_last_event").on(table.workspaceId, table.lastEventId),
  ],
);
