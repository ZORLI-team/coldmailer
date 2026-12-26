/**
 * Data rights (F-052, built by T-065).
 *
 * `data_exports`: one row per workspace export a person asked for. Its id
 * is the `evt_` id of its `export.requested` event; the zip is in R2 at
 * `exports/<workspace>/<id>.zip` once `status` is `ready`, with how many
 * tables and rows it holds and its size. A large workspace's export is
 * several zips, the later ones at `<id>-2.zip` and on (CR-234).
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const EXPORT_STATUSES = ["pending", "ready", "failed"] as const;
export type DataExportStatus = (typeof EXPORT_STATUSES)[number];

/** One table in an export: where its rows are, and what was left out. */
interface ExportedTable {
  readonly name: string;
  /** In order: the number of the zip, from 1, and the file in it. */
  readonly files: readonly { readonly zip: number; readonly file: string }[];
  readonly rows: number;
  readonly omittedColumns: readonly string[];
  readonly redactedColumns: readonly string[];
}

/** How far an export came: the tables it began, and what it last read of the last one. */
export interface DataExportProgress {
  readonly tables: readonly ExportedTable[];
  /** Null when the last of `tables` is whole and the next one is due. */
  readonly within: {
    /** The last file of older events read (CR-231). */
    readonly archive: string | null;
    /** The last row read; 0 before the first. */
    readonly row: number;
  } | null;
}

export const dataExports = sqliteTable(
  "data_exports",
  {
    ...scopeColumns(),
    /** The `evt_` id of the export's `export.requested` event. */
    id: text("id").primaryKey(),
    status: text("status", { enum: EXPORT_STATUSES }).notNull(),
    /** BuildBase user id of who asked for it. */
    requestedBy: text("requested_by").notNull(),
    /** The R2 key of the first zip, once ready; null again when the zips are gone. */
    objectKey: text("object_key"),
    tables: integer("tables"),
    rows: integer("rows"),
    bytes: integer("bytes"),
    /** The zips written so far (CR-234); 0 on an export from before, which has one. */
    files: integer("files").notNull().default(0),
    /** Where the next zip goes on, until the last one is written. */
    progress: text("progress", { mode: "json" }).$type<DataExportProgress>(),
    /** The error code when it failed. */
    failureCode: text("failure_code"),
    completedAt: integer("completed_at"),
  },
  (table) => [index("data_exports_workspace_created").on(table.workspaceId, table.createdAt)],
);
