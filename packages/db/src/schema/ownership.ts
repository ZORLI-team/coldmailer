/**
 * Who owns each resource and who may see it (F-013, built by T-016). One row
 * per resource: its type (`mailbox`, `persona`, ...), its id, its owner (the
 * person's BuildBase user id) and its scope: `personal` (the owner only; a
 * personal mailbox is private), `shared` (every member of the workspace) or
 * `instance` (every workspace; `workspace_id` is null). Sharing changes the
 * scope in place, never copying the resource. `state` is `active`,
 * `awaiting_transfer` (the owner left the workspace and an admin has not yet
 * picked who receives it) or `awaiting_reconnection` (a mailbox whose owner
 * changed: it stays disconnected until the new owner reconnects it).
 */
import { index, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const SCOPES = ["personal", "shared", "instance"] as const;
export type ResourceScope = (typeof SCOPES)[number];

const STATES = ["active", "awaiting_transfer", "awaiting_reconnection"] as const;
export type ResourceState = (typeof STATES)[number];

export const resourceScopes = sqliteTable(
  "resource_scopes",
  {
    ...scopeColumns(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),
    /** The owner's BuildBase user id; null for an instance resource kept by no one. */
    ownerId: text("owner_id"),
    scope: text("scope", { enum: SCOPES }).notNull(),
    state: text("state", { enum: STATES }).notNull().default("active"),
  },
  (table) => [
    primaryKey({ columns: [table.resourceType, table.resourceId] }),
    index("resource_scopes_workspace_type").on(
      table.workspaceId,
      table.resourceType,
      table.resourceId,
    ),
    index("resource_scopes_workspace_owner").on(table.workspaceId, table.ownerId, table.state),
    index("resource_scopes_workspace_state").on(table.workspaceId, table.state, table.resourceId),
  ],
);
