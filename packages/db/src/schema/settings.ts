/** Versioned instance and workspace settings, one row per section (F-010, built by T-012). */
import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const settings = sqliteTable(
  "settings",
  {
    ...scopeColumns(),
    section: text("section").notNull(),
    version: integer("version").notNull().default(1),
    /** The section's value as JSON, validated by the section's zod schema. Never a secret. */
    value: text("value", { mode: "json" }).notNull(),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("settings_workspace_section").on(table.workspaceId, table.section),
    uniqueIndex("settings_instance_section")
      .on(table.section)
      .where(sql`${table.workspaceId} is null`),
  ],
);
