/**
 * Suppression (F-023, built by T-029): the account-wide do-not-contact list.
 * One instance-scoped row (workspace_id null) per suppressed address, so an
 * address suppressed from any workspace is blocked in every workspace. A row
 * keeps only the SHA-256 hash of the normalized address, never the address,
 * so it survives deleting the person everywhere else (AC-F023-4).
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const SUPPRESSION_REASONS = ["unsubscribed", "bounced", "deleted", "manual", "complained"] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];

export const suppressions = sqliteTable(
  "suppressions",
  {
    ...scopeColumns(),
    /** Lower-case hex SHA-256 of the trimmed, lower-cased address. */
    addressHash: text("address_hash").primaryKey(),
    /** Why the address was first suppressed; a later reason never replaces it. */
    reason: text("reason", { enum: SUPPRESSION_REASONS }).notNull(),
    /** The workspace the suppression came from (its link, reply, bounce, spam report or deletion). */
    sourceWorkspaceId: text("source_workspace_id"),
    suppressedAt: integer("suppressed_at").notNull(),
  },
  (table) => [index("suppressions_workspace_suppressed").on(table.workspaceId, table.suppressedAt)],
);
