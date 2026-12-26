/**
 * The workspace export (AC-F052-1): every table that holds workspace rows,
 * read through the workspace's scoped repository (`export-rows.ts`), written
 * as JSON Lines (`tables/<table>.jsonl`, one row per line, columns by their
 * API names) with `manifest.json` naming each table, its files, its row
 * count and the columns left out, zipped and stored in R2 at
 * `exports/<workspace>/<id>.zip`. The zip is streamed (T-083): each page of
 * rows is compressed as it is read and the archive goes to R2 as a multipart
 * upload EXPORT_PART_BYTES at a time, so the Worker never holds it whole; a
 * failure part way aborts the upload.
 *
 * One zip holds up to EXPORT_FILE_ROWS rows or EXPORT_FILE_BYTES of text; a
 * larger workspace gets more of them (CR-234), each written by its own queue
 * message from where the one before stopped (`DataExportProgress`), with the
 * manifest in the last. A table that goes on in the next zip goes on there
 * as `tables/<table>-2.jsonl`, so all of them unpack into one folder.
 *
 * Secret material (vault ciphertexts, the wrapped data keys, API key hashes)
 * is left out and named in the manifest; raw messages stay in R2 and message
 * text in the search index, so neither is in the zip. Other members' private
 * mailbox content is left out (`export-private.ts`).
 */
import type { Id } from "@ce/core/ids";
import { workspaceTables, type DataExportProgress, type ScopedRepository } from "@ce/db";
import { WORKSPACE_BLOBS } from "../../config/index.ts";
import {
  Allowance,
  EXPORT_LIMITS,
  FROM_THE_START,
  tablePages,
  type ExportLimits,
  type Place,
} from "./export-rows.ts";
import { PRIVATE_CONTENT_COLUMNS, type Redact } from "./export-private.ts";
import { MultipartSink } from "./stream/multipart.ts";
import { StreamingZip } from "./stream/zip-stream.ts";

/** Export manifest format; a change to the layout is a new number. */
export const EXPORT_FORMAT = 2;

/** Columns never exported, by table: secrets stay in the vault (CL-SEC-02). */
export const OMITTED_COLUMNS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  vault_entries: ["ciphertext", "iv"],
  data_keys: ["wrappedKey", "iv"],
  api_keys: ["secretHash"],
  address_checks: ["codeHash"],
});

export const EXPORT_NOTES: readonly string[] = Object.freeze([
  "Each table's files hold the workspace's rows of that table, one JSON object per line, oldest first.",
  "A large workspace's export is several zips, numbered from 1; this manifest is in the last one. A table's files say which zip each is in, and all zips unpack into one folder.",
  "Times are Unix epoch milliseconds.",
  "Secret material is left out: see each table's omittedColumns.",
  "Raw messages are not included; message bodies are kept only in R2 and the search index.",
  "The suppression list is instance-wide and keeps only SHA-256 hashes of addresses; it is not included.",
  "Other members' private mailbox content is left out: in their rows, each table's redactedColumns are null.",
]);

export type ExportTable = DataExportProgress["tables"][number];

export interface ExportManifest {
  readonly format: number;
  readonly workspaceId: Id<"ws">;
  readonly exportId: Id<"evt">;
  readonly createdAt: number;
  /** How many zips the export is. */
  readonly zips: number;
  readonly tables: readonly ExportTable[];
  readonly notes: readonly string[];
}

export interface ExportRequest {
  readonly workspaceId: Id<"ws">;
  readonly exportId: Id<"evt">;
  readonly now: number;
  readonly redact: Redact;
  /** The zip to write, from 1. */
  readonly zip: number;
  /** Where the zip before stopped; null for the first one. */
  readonly progress: DataExportProgress | null;
}

export interface WrittenZip {
  readonly key: string;
  readonly bytes: number;
  readonly progress: DataExportProgress;
  /** Whether every table is written; else the next zip goes on from `progress`. */
  readonly done: boolean;
}

/** The R2 key of an export's zip: `exports/<workspace>/<id>.zip`, and `<id>-2.zip` for the second. */
export function exportKey(workspaceId: Id<"ws">, exportId: string, zip = 1): string {
  return `${WORKSPACE_BLOBS.exports}${workspaceId}/${exportId}${numbered(zip)}.zip`;
}

/** What tells the second and later ones apart: `-2`, and nothing for the first. */
export const numbered = (at: number): string => (at === 1 ? "" : `-${String(at)}`);

function withoutColumns(row: object, omitted: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !omitted.includes(key)));
}

/** The table as the manifest has it before any of its rows are written. */
const newTable = (name: string): ExportTable => ({
  name,
  files: [],
  rows: 0,
  omittedColumns: OMITTED_COLUMNS[name] ?? [],
  redactedColumns: PRIVATE_CONTENT_COLUMNS[name]?.columns ?? [],
});

/** Writes one zip, table by table, and keeps how far it came. */
class ZipOfTables {
  readonly #repository: ScopedRepository;
  readonly #bucket: R2Bucket;
  readonly #request: ExportRequest;
  readonly #archive: StreamingZip;
  readonly #allowance: Allowance;
  readonly #encoder = new TextEncoder();
  #tables: ExportTable[];
  #within: Place | null;

  constructor(
    source: { repository: ScopedRepository; bucket: R2Bucket },
    request: ExportRequest,
    archive: StreamingZip,
    limits: ExportLimits,
  ) {
    this.#repository = source.repository;
    this.#bucket = source.bucket;
    this.#request = request;
    this.#archive = archive;
    this.#allowance = new Allowance(limits);
    this.#tables = [...(request.progress?.tables ?? [])];
    this.#within = request.progress?.within ?? null;
  }

  get progress(): DataExportProgress {
    return { tables: this.#tables, within: this.#within };
  }

  /** The table's rows from `from` as JSON Lines, a page per chunk, until this zip is full. */
  async *#lines(table: ReturnType<typeof workspaceTables>[number], from: Place) {
    const omitted = OMITTED_COLUMNS[table.name] ?? [];
    const full = () => this.#allowance.full;
    this.#within = from;
    for await (const page of tablePages(this.#repository, this.#bucket, table.table, from, full)) {
      if (page === null) return;
      const text = page.rows
        .map(
          (row) =>
            `${JSON.stringify(this.#request.redact(table.name, withoutColumns(row, omitted)))}\n`,
        )
        .join("");
      const bytes = this.#encoder.encode(text);
      this.#allowance.take(page.rows.length, bytes.length);
      this.#within = page.next;
      yield bytes;
    }
    this.#within = null;
  }

  /** Adds what fits of the tables still to come; answers whether that was all of them. */
  async addTables(): Promise<boolean> {
    const tables = workspaceTables();
    const last = tables.findIndex(({ name }) => name === this.#tables.at(-1)?.name);
    const from = this.#within === null ? last + 1 : last;
    for (const table of tables.slice(from)) {
      if (this.#allowance.full) return false;
      const begun = this.#within === null ? newTable(table.name) : this.#tables.pop();
      if (begun === undefined) return false;
      const file = `tables/${table.name}${numbered(begun.files.length + 1)}.jsonl`;
      const before = this.#allowance.rows;
      await this.#archive.add(file, this.#lines(table, this.#within ?? FROM_THE_START));
      this.#tables.push({
        ...begun,
        files: [...begun.files, { zip: this.#request.zip, file }],
        rows: begun.rows + this.#allowance.rows - before,
      });
      if (this.#within !== null) return false;
    }
    return true;
  }

  /** Written last, once the counts are known, and listed first. */
  async addManifest(): Promise<void> {
    const { workspaceId, exportId, now, zip } = this.#request;
    const manifest: ExportManifest = {
      format: EXPORT_FORMAT,
      workspaceId,
      exportId,
      createdAt: now,
      zips: zip,
      tables: this.#tables,
      notes: EXPORT_NOTES,
    };
    const text = this.#encoder.encode(JSON.stringify(manifest, null, 2));
    await this.#archive.add("manifest.json", [text], { listFirst: true });
  }
}

/**
 * Reads the workspace's tables from where the export stands and streams one
 * zip of them to `bucket`, with the manifest when it is the last; on any
 * failure the upload is aborted and the error thrown (a retryable one leaves
 * this zip to be tried again).
 */
export async function writeExportZip(
  repository: ScopedRepository,
  bucket: R2Bucket,
  request: ExportRequest,
  limits: ExportLimits = EXPORT_LIMITS,
): Promise<WrittenZip> {
  const { workspaceId, exportId, zip } = request;
  const key = exportKey(workspaceId, exportId, zip);
  const options = {
    httpMetadata: { contentType: "application/zip" },
    customMetadata: { workspaceId, exportId },
  };
  const sink = await MultipartSink.open(bucket, key, options, limits.partBytes);
  try {
    const archive = new StreamingZip(sink);
    const writing = new ZipOfTables({ repository, bucket }, request, archive, limits);
    const done = await writing.addTables();
    if (done) await writing.addManifest();
    const bytes = await archive.finish();
    await sink.complete();
    return { key, bytes, progress: writing.progress, done };
  } catch (error) {
    await sink.abort();
    throw error;
  }
}
