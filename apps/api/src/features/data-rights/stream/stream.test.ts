// T-083: the streamed workspace export (AC-F052-1) on Miniflare's R2: the
// zip goes up as a multipart upload one part at a time, a multi-part export
// is the same zip as a one-part one, an export larger than one zip goes on
// in the next (CR-234), and an upload cut short is aborted and retried.
// Fake rows only.
import { EXPORT_READ_ROWS } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { workspaceTables, type ScopedRepository, type ScopedTable } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { EXPORT_LIMITS, type ExportLimits } from "../export-rows.ts";
import { exportKey, writeExportZip } from "../export.ts";
import { unzip, useDataRights } from "../fixtures/data-rights.ts";

useDataRights();

// R2's smallest part outside the last; Miniflare checks it as R2 does.
const MIB = 1024 * 1024;
const SMALL_PARTS: ExportLimits = { ...EXPORT_LIMITS, partBytes: 5 * MIB };
const ONE_PART: ExportLimits = { ...EXPORT_LIMITS, partBytes: 64 * MIB };
const ROWS = 16_000;
const NOTE_BYTES = 640;
const RANDOM_CHUNK = 49_152;
// Megabytes of rows: more than vitest's default 5 s on a busy machine.
const HEAVY_TIMEOUT_MS = 60_000;

/** Text that deflate cannot shrink much, so a few MiB of rows make a few MiB of zip. */
function noise(characters: number): string {
  const chunks: string[] = [];
  for (let length = 0; length < characters; length += (RANDOM_CHUNK / 3) * 4) {
    const random = crypto.getRandomValues(new Uint8Array(RANDOM_CHUNK));
    chunks.push(btoa(String.fromCharCode(...random)));
  }
  return chunks.join("");
}

/** A repository whose `contacts` table holds ROWS made-up rows and every other table none. */
function manyRows(workspaceId: Id<"ws">, failOn?: string) {
  const contacts = workspaceTables().find((each) => each.name === "contacts")?.table;
  const failing = workspaceTables().find((each) => each.name === failOn)?.table;
  const notes = noise(ROWS * NOTE_BYTES);
  const reads = { pages: 0 };
  let next = 0;
  const repository = {
    /** The export asks which rows there are, then for them a page at a time (CR-230). */
    aggregate(table: ScopedTable) {
      reads.pages += 1;
      if (table === failing) return Promise.reject(new TypeError("D1 is busy"));
      if (table !== contacts) return Promise.resolve([]);
      next = 0;
      return Promise.resolve(Array.from({ length: ROWS }, (_, index) => ({ row: index + 1 })));
    },
    select(table: ScopedTable) {
      if (table !== contacts) return Promise.resolve([]);
      reads.pages += 1;
      const start = next;
      next = Math.min(ROWS, start + EXPORT_READ_ROWS);
      const page = [];
      for (let index = start; index < next; index += 1)
        page.push({
          id: `ct_${index}`,
          workspaceId,
          notes: notes.slice(index * NOTE_BYTES, (index + 1) * NOTE_BYTES),
        });
      return Promise.resolve(page);
    },
  };
  return { repository: repository as unknown as ScopedRepository, reads };
}

interface Recorded {
  parts: number[];
  aborted: number;
  puts: number;
}

/** Miniflare's R2, recording each part's size and each abort; `failPart` cuts the upload short. */
function recordingBucket(failPart?: number): { bucket: R2Bucket; recorded: Recorded } {
  const recorded: Recorded = { parts: [], aborted: 0, puts: 0 };
  const bucket = {
    put: () => {
      recorded.puts += 1;
      return Promise.reject(new Error("an export is never put whole"));
    },
    createMultipartUpload: async (key: string, options?: R2MultipartOptions) => {
      const upload = await env.BLOBS.createMultipartUpload(key, options);
      return {
        key: upload.key,
        uploadId: upload.uploadId,
        uploadPart: (partNumber: number, value: Uint8Array) => {
          if (partNumber === failPart) return Promise.reject(new TypeError("R2 is busy"));
          recorded.parts.push(value.length);
          return upload.uploadPart(partNumber, value);
        },
        abort: () => {
          recorded.aborted += 1;
          return upload.abort();
        },
        complete: (parts: R2UploadedPart[]) => upload.complete(parts),
      };
    },
  } as unknown as R2Bucket;
  return { bucket, recorded };
}

async function stored(key: string): Promise<Uint8Array | null> {
  const object = await env.BLOBS.get(key);
  return object === null ? null : new Uint8Array(await object.arrayBuffer());
}

/** The SHA-256 of `bytes` in hex: comparing two zips of megabytes byte by byte in `expect` is slow. */
async function digest(bytes: Uint8Array | null): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes ?? new Uint8Array()));
  return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const ids = (n: number) => ({
  workspaceId: `ws_streamed${n}` as Id<"ws">,
  exportId: `evt_streamed${n}` as Id<"evt">,
  now: 1_700_000_000_000,
  redact: (_table: string, row: Record<string, unknown>) => row,
  zip: 1,
  progress: null,
});

describe("the streamed workspace export", () => {
  it(
    "AC-F052-1 uploads an export larger than one part in parts, never as one buffer, and it reads back whole",
    async () => {
      const request = ids(1);
      const { repository } = manyRows(request.workspaceId);
      const { bucket, recorded } = recordingBucket();
      const written = await writeExportZip(repository, bucket, request, SMALL_PARTS);
      expect(recorded.puts).toBe(0);
      expect(recorded.parts.length).toBeGreaterThan(1);
      // Every part but the last is exactly one part long; none is bigger.
      for (const size of recorded.parts.slice(0, -1)) expect(size).toBe(SMALL_PARTS.partBytes);
      expect(recorded.parts.at(-1)).toBeLessThanOrEqual(SMALL_PARTS.partBytes);
      expect(written.bytes).toBe(recorded.parts.reduce((total, size) => total + size, 0));
      expect(written.progress.tables.find(({ name }) => name === "contacts")?.rows).toBe(ROWS);
      const archive = await stored(exportKey(request.workspaceId, request.exportId));
      expect(archive?.length).toBe(written.bytes);
      const files = await unzip(archive ?? new Uint8Array());
      expect([...files.keys()][0]).toBe("manifest.json");
      const manifest = JSON.parse(files.get("manifest.json") ?? "{}") as {
        tables: { name: string; rows: number }[];
      };
      expect(manifest.tables.find((table) => table.name === "contacts")?.rows).toBe(ROWS);
      const lines = (files.get("tables/contacts.jsonl") ?? "").split("\n").filter(Boolean);
      expect(lines).toHaveLength(ROWS);
      expect(JSON.parse(lines[ROWS - 1] ?? "{}")).toMatchObject({ id: `ct_${ROWS - 1}` });
    },
    HEAVY_TIMEOUT_MS,
  );

  it(
    "AC-F052-1 a multi-part export is the same zip as a one-part one",
    async () => {
      const request = ids(2);
      const { repository } = manyRows(request.workspaceId);
      const key = exportKey(request.workspaceId, request.exportId);
      const many = recordingBucket();
      await writeExportZip(repository, many.bucket, request, SMALL_PARTS);
      const inParts = await stored(key);
      const one = recordingBucket();
      await writeExportZip(repository, one.bucket, request, ONE_PART);
      const whole = await stored(key);
      expect(many.recorded.parts.length).toBeGreaterThan(1);
      expect(one.recorded.parts).toHaveLength(1);
      expect(inParts).not.toBeNull();
      expect(inParts?.length).toBe(whole?.length);
      expect(await digest(inParts)).toBe(await digest(whole));
    },
    HEAVY_TIMEOUT_MS,
  );

  it(
    "AC-F052-1 an upload or a table read cut short is aborted and the export can be tried again",
    async () => {
      const request = ids(4);
      const key = exportKey(request.workspaceId, request.exportId);
      const cut = recordingBucket(2);
      const failure = await writeExportZip(
        manyRows(request.workspaceId).repository,
        cut.bucket,
        request,
        SMALL_PARTS,
      ).catch(toAppError);
      expect(failure).toMatchObject({ kind: "retryable" });
      expect(cut.recorded.aborted).toBe(1);
      expect(await stored(key)).toBeNull();
      const unread = recordingBucket();
      const readFailure = await writeExportZip(
        manyRows(request.workspaceId, "messages").repository,
        unread.bucket,
        request,
        SMALL_PARTS,
      ).catch(toAppError);
      expect(readFailure).toMatchObject({ kind: "retryable" });
      expect(unread.recorded.aborted).toBe(1);
      expect(await stored(key)).toBeNull();
      // Tried again, it is written whole.
      await writeExportZip(
        manyRows(request.workspaceId).repository,
        env.BLOBS,
        request,
        SMALL_PARTS,
      );
      expect(await stored(key)).not.toBeNull();
    },
    HEAVY_TIMEOUT_MS,
  );
});
