/**
 * The workspace export (AC-F052-1): every table that holds workspace rows,
 * read through the workspace's scoped repository EXPORT_READ_ROWS at a
 * time, written as JSON Lines (`tables/<table>.jsonl`, one row per line,
 * columns by their API names) with `manifest.json` naming each table, its
 * file, its row count and the columns left out, zipped and stored in R2 at
 * `exports/<workspace>/<id>.zip`. The zip is streamed (T-083): each page of
 * rows is compressed as it is read and the archive goes to R2 as a multipart
 * upload EXPORT_PART_BYTES at a time, so the Worker never holds it whole; an
 * export past EXPORT_MAX_BYTES, or any failure part way, aborts the upload. Secret material (vault ciphertexts, the
 * wrapped data keys, API key hashes) is left out and named in the manifest;
 * raw messages stay in R2 and message text in the search index, so neither
 * is in the zip. Other members' private mailbox content is left out
 * (`export-private.ts`).
 */
import { EXPORT_READ_ROWS, EXPORT_ROW_IDS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  outboxEvents,
  rowOrder,
  writtenAfter,
  writtenAt,
  workspaceTables,
  type ScopedRepository,
  type ScopedTable,
} from "@ce/db";
import { WORKSPACE_BLOBS } from "../../config/index.ts";
import { allArchived } from "../../events/archive.ts";
import { PRIVATE_CONTENT_COLUMNS, type Redact } from "./export-private.ts";
import { EXPORT_LIMITS, MultipartSink, type MultipartLimits } from "./stream/multipart.ts";
import { StreamingZip } from "./stream/zip-stream.ts";

/** Export manifest format; a change to the layout is a new number. */
export const EXPORT_FORMAT = 1;

/** Columns never exported, by table: secrets stay in the vault (CL-SEC-02). */
export const OMITTED_COLUMNS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  vault_entries: ["ciphertext", "iv"],
  data_keys: ["wrappedKey", "iv"],
  api_keys: ["secretHash"],
  address_checks: ["codeHash"],
});

export const EXPORT_NOTES: readonly string[] = Object.freeze([
  "Each tables/<table>.jsonl file holds the workspace's rows of one table, one JSON object per line, oldest first.",
  "Times are Unix epoch milliseconds.",
  "Secret material is left out: see each table's omittedColumns.",
  "Raw messages are not included; message bodies are kept only in R2 and the search index.",
  "The suppression list is instance-wide and keeps only SHA-256 hashes of addresses; it is not included.",
  "Other members' private mailbox content is left out: in their rows, each table's redactedColumns are null.",
]);

export interface ExportTable {
  readonly name: string;
  readonly file: string;
  readonly rows: number;
  readonly omittedColumns: readonly string[];
  readonly redactedColumns: readonly string[];
}

export interface ExportManifest {
  readonly format: number;
  readonly workspaceId: Id<"ws">;
  readonly exportId: Id<"evt">;
  readonly createdAt: number;
  readonly tables: readonly ExportTable[];
  readonly notes: readonly string[];
}

export interface WrittenExport {
  readonly key: string;
  readonly tables: number;
  readonly rows: number;
  readonly bytes: number;
}

/** The R2 key of an export: `exports/<workspace>/<id>.zip`. */
export function exportKey(workspaceId: Id<"ws">, exportId: string): string {
  return `${WORKSPACE_BLOBS.exports}${workspaceId}/${exportId}.zip`;
}

function withoutColumns(row: object, omitted: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !omitted.includes(key)));
}

/**
 * Which rows each page holds. They are looked up EXPORT_ROW_IDS at a time, so
 * no page reads its way past the pages before it, however long the table is.
 */
async function* rowPages(repository: ScopedRepository, table: ScopedTable) {
  for (let last = 0; ;) {
    const found = await repository.aggregate(
      table,
      { row: rowOrder },
      { where: writtenAfter(last), orderBy: [rowOrder], limit: EXPORT_ROW_IDS, groupBy: [] },
    );
    const rows = found.map(({ row }) => row);
    for (let at = 0; at < rows.length; at += EXPORT_READ_ROWS)
      yield rows.slice(at, at + EXPORT_READ_ROWS);
    last = rows.at(-1) ?? last;
    if (rows.length < EXPORT_ROW_IDS) return;
  }
}

/** The table's rows: older events from their files first (CR-231), then a page at a time. */
async function* tableRows(repository: ScopedRepository, bucket: R2Bucket, table: ScopedTable) {
  if (table === outboxEvents) yield* allArchived(bucket, repository);
  for await (const rows of rowPages(repository, table))
    yield await repository.select(table, { where: writtenAt(rows), orderBy: [rowOrder] });
}

/** The table's rows as JSON Lines, a page per chunk; counts each row. */
async function* tableLines(
  repository: ScopedRepository,
  source: {
    bucket: R2Bucket;
    name: string;
    table: ScopedTable;
    omitted: readonly string[];
    redact: Redact;
  },
  counted: (rows: number) => void,
): AsyncGenerator<Uint8Array> {
  const { bucket, name, table, omitted, redact } = source;
  const encoder = new TextEncoder();
  for await (const page of tableRows(repository, bucket, table)) {
    counted(page.length);
    yield encoder.encode(
      page.map((row) => `${JSON.stringify(redact(name, withoutColumns(row, omitted)))}\n`).join(""),
    );
  }
}

/**
 * Reads every table of the workspace and streams it, zipped with its
 * manifest, to `bucket`; on any failure the upload is aborted and the error
 * thrown (a retryable one leaves the export to be tried again).
 */
export async function writeExport(
  repository: ScopedRepository,
  bucket: R2Bucket,
  request: { workspaceId: Id<"ws">; exportId: Id<"evt">; now: number; redact: Redact },
  limits: MultipartLimits = EXPORT_LIMITS,
): Promise<WrittenExport> {
  const key = exportKey(request.workspaceId, request.exportId);
  const sink = await MultipartSink.open(
    bucket,
    key,
    {
      httpMetadata: { contentType: "application/zip" },
      customMetadata: { workspaceId: request.workspaceId, exportId: request.exportId },
    },
    limits,
  );
  try {
    const archive = new StreamingZip(sink);
    const tables: ExportTable[] = [];
    for (const { name, table } of workspaceTables()) {
      const omittedColumns = OMITTED_COLUMNS[name] ?? [];
      const file = `tables/${name}.jsonl`;
      let rows = 0;
      await archive.add(
        file,
        tableLines(
          repository,
          { bucket, name, table, omitted: omittedColumns, redact: request.redact },
          (count) => {
            rows += count;
          },
        ),
      );
      const redactedColumns = PRIVATE_CONTENT_COLUMNS[name]?.columns ?? [];
      tables.push({ name, file, rows, omittedColumns, redactedColumns });
    }
    const manifest: ExportManifest = {
      format: EXPORT_FORMAT,
      workspaceId: request.workspaceId,
      exportId: request.exportId,
      createdAt: request.now,
      tables,
      notes: EXPORT_NOTES,
    };
    // Written last, once the counts are known, and listed first as before.
    await archive.add(
      "manifest.json",
      [new TextEncoder().encode(JSON.stringify(manifest, null, 2))],
      { listFirst: true },
    );
    const bytes = await archive.finish();
    await sink.complete();
    return {
      key,
      tables: tables.length,
      rows: tables.reduce((total, table) => total + table.rows, 0),
      bytes,
    };
  } catch (error) {
    await sink.abort();
    throw error;
  }
}
