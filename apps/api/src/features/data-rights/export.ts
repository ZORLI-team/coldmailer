/**
 * The workspace export (AC-F052-1): every table that holds workspace rows,
 * read through the workspace's scoped repository EXPORT_READ_ROWS at a
 * time, written as JSON Lines (`tables/<table>.jsonl`, one row per line,
 * columns by their API names) with `manifest.json` naming each table, its
 * file, its row count and the columns left out, zipped and stored in R2 at
 * `exports/<workspace>/<id>.zip`. Secret material (vault ciphertexts, the
 * wrapped data keys, API key hashes) is left out and named in the manifest;
 * raw messages stay in R2 and message text in the search index, so neither
 * is in the zip.
 */
import { EXPORT_READ_ROWS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { rowOrder, workspaceTables, type ScopedRepository, type ScopedTable } from "@ce/db";
import { zip, type ZipFile } from "./zip.ts";

/** Export manifest format; a change to the layout is a new number. */
export const EXPORT_FORMAT = 1;

/** Columns never exported, by table: secrets stay in the vault (CL-SEC-02). */
export const OMITTED_COLUMNS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  vault_entries: ["ciphertext", "iv"],
  data_keys: ["wrappedKey", "iv"],
  api_keys: ["secretHash"],
});

export const EXPORT_NOTES: readonly string[] = Object.freeze([
  "Each tables/<table>.jsonl file holds the workspace's rows of one table, one JSON object per line, oldest first.",
  "Times are Unix epoch milliseconds.",
  "Secret material is left out: see each table's omittedColumns.",
  "Raw messages are not included; message bodies are kept only in R2 and the search index.",
  "The suppression list is instance-wide and keeps only SHA-256 hashes of addresses; it is not included.",
]);

export interface ExportTable {
  readonly name: string;
  readonly file: string;
  readonly rows: number;
  readonly omittedColumns: readonly string[];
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
  return `exports/${workspaceId}/${exportId}.zip`;
}

function withoutColumns(row: object, omitted: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !omitted.includes(key)));
}

async function tableLines(
  repository: ScopedRepository,
  table: ScopedTable,
  omitted: readonly string[],
): Promise<{ lines: string[]; rows: number }> {
  const lines: string[] = [];
  for (let offset = 0; ; offset += EXPORT_READ_ROWS) {
    const page = await repository.select(table, {
      orderBy: [rowOrder],
      limit: EXPORT_READ_ROWS,
      offset,
    });
    for (const row of page) lines.push(JSON.stringify(withoutColumns(row, omitted)));
    if (page.length < EXPORT_READ_ROWS) return { lines, rows: lines.length };
  }
}

/** Reads every table of the workspace, zips it with its manifest and stores it in `bucket`. */
export async function writeExport(
  repository: ScopedRepository,
  bucket: R2Bucket,
  request: { workspaceId: Id<"ws">; exportId: Id<"evt">; now: number },
): Promise<WrittenExport> {
  const encoder = new TextEncoder();
  const files: ZipFile[] = [];
  const tables: ExportTable[] = [];
  for (const { name, table } of workspaceTables()) {
    const omittedColumns = OMITTED_COLUMNS[name] ?? [];
    const { lines, rows } = await tableLines(repository, table, omittedColumns);
    const file = `tables/${name}.jsonl`;
    files.push({ name: file, data: encoder.encode(lines.map((line) => `${line}\n`).join("")) });
    tables.push({ name, file, rows, omittedColumns });
  }
  const manifest: ExportManifest = {
    format: EXPORT_FORMAT,
    workspaceId: request.workspaceId,
    exportId: request.exportId,
    createdAt: request.now,
    tables,
    notes: EXPORT_NOTES,
  };
  const archive = await zip([
    { name: "manifest.json", data: encoder.encode(JSON.stringify(manifest, null, 2)) },
    ...files,
  ]);
  const key = exportKey(request.workspaceId, request.exportId);
  await bucket.put(key, archive, {
    httpMetadata: { contentType: "application/zip" },
    customMetadata: { workspaceId: request.workspaceId, exportId: request.exportId },
  });
  return {
    key,
    tables: tables.length,
    rows: tables.reduce((total, table) => total + table.rows, 0),
    bytes: archive.length,
  };
}
