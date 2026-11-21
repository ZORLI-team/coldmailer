/**
 * Who changed what and when (settings, secrets, sharing). Append-only. The
 * row id is an internal sequence: audit rows are never addressed from outside.
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const auditLog = sqliteTable(
  "audit_log",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    ...scopeColumns(),
    /** A user id, an agent id or `system`. */
    actor: text("actor").notNull(),
    /** `noun.past_tense_verb`, for example `secret.replaced`. */
    action: text("action").notNull(),
    subject: text("subject"),
    /** JSON snapshots with secrets left out. */
    before: text("before", { mode: "json" }),
    after: text("after", { mode: "json" }),
    correlationId: text("correlation_id"),
  },
  (table) => [index("audit_log_workspace_created").on(table.workspaceId, table.createdAt)],
);
