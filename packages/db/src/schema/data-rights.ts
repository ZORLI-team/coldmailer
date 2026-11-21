/**
 * Data rights (F-052, built by T-065).
 *
 * - `data_exports`: one row per workspace export a person asked for. Its id
 *   is the `evt_` id of its `export.requested` event; the zip is in R2 at
 *   `exports/<workspace>/<id>.zip` once `status` is `ready`, with how many
 *   tables and rows it holds and its size.
 * - `persona_agent_conversations`: which persona agent conversations exist
 *   (one agent per person, workspace and persona key, CR-069), written when
 *   a person talks to the agent, so a person's conversations, and all of a
 *   workspace's, can be found and deleted: the words themselves are in the
 *   agent's Durable Object storage, never here.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const EXPORT_STATUSES = ["pending", "ready", "failed"] as const;
export type DataExportStatus = (typeof EXPORT_STATUSES)[number];

export const dataExports = sqliteTable(
  "data_exports",
  {
    ...scopeColumns(),
    /** The `evt_` id of the export's `export.requested` event. */
    id: text("id").primaryKey(),
    status: text("status", { enum: EXPORT_STATUSES }).notNull(),
    /** BuildBase user id of who asked for it. */
    requestedBy: text("requested_by").notNull(),
    /** The R2 key of the zip, once ready. */
    objectKey: text("object_key"),
    tables: integer("tables"),
    rows: integer("rows"),
    bytes: integer("bytes"),
    /** The error code when it failed. */
    failureCode: text("failure_code"),
    completedAt: integer("completed_at"),
  },
  (table) => [index("data_exports_workspace_created").on(table.workspaceId, table.createdAt)],
);

export const personaAgentConversations = sqliteTable(
  "persona_agent_conversations",
  {
    ...scopeColumns(),
    /** BuildBase user id of the person talking to the agent. */
    userId: text("user_id").notNull(),
    /** The persona's `prs_` id, or `new` for a persona not saved yet. */
    personaKey: text("persona_key").notNull(),
  },
  (table) => [
    uniqueIndex("persona_agent_conversations_workspace_user_key").on(
      table.workspaceId,
      table.userId,
      table.personaKey,
    ),
  ],
);
