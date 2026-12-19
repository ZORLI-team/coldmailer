/**
 * Hosted mode: SMTP address checks (CR-139, CR-144). One row per workspace,
 * person and address (`key`, a SHA-256 of the three): the SHA-256 of the
 * code the latest check email carries, the wrong tries it has taken, when it
 * stops working, and how many check emails were sent in the window that
 * started at `windowStartedAt`. A D1 row rather than KV, so a try is counted
 * by one atomic update (`attempts < ADDRESS_CHECK_ATTEMPTS_MAX`) that
 * parallel guesses cannot race past, and new codes are limited to
 * ADDRESS_CHECK_SENDS_MAX a window. Rows are cleared once used, and by the
 * daily purge once expired.
 */
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const addressChecks = sqliteTable(
  "address_checks",
  {
    ...scopeColumns(),
    key: text("key").notNull(),
    /** SHA-256 of the key and the code, hex. */
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull(),
    expiresAt: integer("expires_at").notNull(),
    sends: integer("sends").notNull(),
    windowStartedAt: integer("window_started_at").notNull(),
  },
  (table) => [uniqueIndex("address_checks_workspace_key").on(table.workspaceId, table.key)],
);
