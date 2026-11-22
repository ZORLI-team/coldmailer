/** Per-account data keys, stored only wrapped by MASTER_KEY (F-008, built by T-011). */
import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const dataKeys = sqliteTable(
  "data_keys",
  {
    ...scopeColumns(),
    version: integer("version").notNull(),
    wrappedKey: text("wrapped_key").notNull(),
    iv: text("iv").notNull(),
    retiredAt: integer("retired_at"),
  },
  (table) => [
    uniqueIndex("data_keys_workspace_version").on(table.workspaceId, table.version),
    uniqueIndex("data_keys_instance_version")
      .on(table.version)
      .where(sql`${table.workspaceId} is null`),
  ],
);
