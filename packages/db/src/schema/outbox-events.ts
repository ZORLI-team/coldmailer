/**
 * The transactional outbox (D-007): one row per emitted event, written in the
 * same batch as the state change. The dispatcher marks rows sent; the sweeper
 * re-sends rows still unsent after OUTBOX_SWEEP_SECONDS (T-009).
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const outboxEvents = sqliteTable(
  "outbox_events",
  {
    /** The event id (`evt_`). */
    id: text("id").primaryKey(),
    ...scopeColumns(),
    type: text("type").notNull(),
    version: integer("version").notNull(),
    occurredAt: integer("occurred_at").notNull(),
    subject: text("subject"),
    actor: text("actor"),
    correlationId: text("correlation_id").notNull(),
    causationId: text("causation_id"),
    /** Ids, not content: email bodies stay in R2. */
    payload: text("payload", { mode: "json" }).notNull(),
    dispatchedAt: integer("dispatched_at"),
  },
  (table) => [
    index("outbox_events_workspace_created").on(table.workspaceId, table.createdAt),
    index("outbox_events_workspace_correlation").on(table.workspaceId, table.correlationId),
    // The event explorer filters by type, newest first (CR-123, PERF-7).
    index("outbox_events_workspace_type_created").on(
      table.workspaceId,
      table.type,
      table.createdAt,
    ),
    index("outbox_events_workspace_subject").on(
      table.workspaceId,
      table.subject,
      table.createdAt,
      table.id,
    ),
    index("outbox_events_unsent")
      .on(table.createdAt)
      .where(sql`${table.dispatchedAt} is null`),
  ],
);
