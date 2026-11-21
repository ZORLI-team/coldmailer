/**
 * Encrypted secrets (F-008, built by T-011): AES-256-GCM ciphertext under the
 * account's data key. Only the last 4 characters are kept in clear, for display.
 */
import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const vaultEntries = sqliteTable(
  "vault_entries",
  {
    ...scopeColumns(),
    /** A stable name, for example `google.client_secret`. */
    name: text("name").notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    dataKeyVersion: integer("data_key_version").notNull(),
    last4: text("last4").notNull(),
    updatedBy: text("updated_by"),
    lastUsedAt: integer("last_used_at"),
  },
  (table) => [
    uniqueIndex("vault_entries_workspace_name").on(table.workspaceId, table.name),
    uniqueIndex("vault_entries_instance_name")
      .on(table.name)
      .where(sql`${table.workspaceId} is null`),
  ],
);
