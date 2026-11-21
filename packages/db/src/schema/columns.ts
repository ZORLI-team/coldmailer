/**
 * Columns every scoped table shares (CL-DATA-02). `workspace_id` is null for
 * instance-wide rows (instance settings, instance secrets, platform events);
 * the scoped repository filters on it for every read, update and delete.
 * Times are Unix epoch milliseconds.
 */
import { integer, text } from "drizzle-orm/sqlite-core";

export function scopeColumns() {
  return {
    workspaceId: text("workspace_id"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  };
}
