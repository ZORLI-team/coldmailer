/**
 * Older events in R2 (CR-231). A file holds up to EVENT_ARCHIVE_ROWS events
 * of one workspace as gzipped JSON Lines, oldest first, each line the row as
 * `outbox_events` held it; its `event_archives` row says what is in it. The
 * file is written first, then its row is added and the events deleted in one
 * batch, so an event is always in the database, in a file, or for a moment
 * in both.
 */
import {
  EVENT_ARCHIVE_LOOKUPS_MAX,
  EVENT_ARCHIVE_ROWS,
  EVENT_RETENTION_DAYS,
  R2_DELETE_KEYS_MAX,
} from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import {
  and,
  asc,
  eventArchives,
  gt,
  gte,
  inJsonList,
  isNotNull,
  lt,
  lte,
  not,
  outboxEvents,
  type OutboxRow,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { WORKSPACE_BLOBS } from "../config/index.ts";
import type { EventRuntime } from "./runtime.ts";

export type ArchiveRow = Row<typeof eventArchives>;

const FORMAT = "gzip";
const LINE_END = "\n";

function through(
  bytes: string | ReadableStream<Uint8Array>,
  stream: CompressionStream | DecompressionStream,
): Response {
  const body = new Response(bytes).body;
  return new Response(body === null ? null : body.pipeThrough(stream));
}

/** The smallest and largest of `ids`, which sort by when they were made. */
function idRange(ids: readonly string[]) {
  const sorted = [...ids].sort();
  return { firstEventId: sorted[0] ?? "", lastEventId: sorted.at(-1) ?? "" };
}

/**
 * Moves the workspace's oldest events recorded before `cutoff` to one file:
 * dispatched ones that no waiting dead letter (`kept`) still needs. Answers
 * how many went.
 */
export async function archivePart(
  runtime: EventRuntime,
  bucket: R2Bucket,
  workspace: ScopedRepository,
  cutoff: number,
  kept: readonly string[],
): Promise<number> {
  const rows = await workspace.select(outboxEvents, {
    where: and(
      isNotNull(outboxEvents.dispatchedAt),
      lt(outboxEvents.createdAt, cutoff),
      kept.length === 0 ? undefined : not(inJsonList(outboxEvents.id, kept)),
    ),
    orderBy: [asc(outboxEvents.createdAt)],
    limit: EVENT_ARCHIVE_ROWS,
  });
  const [first] = rows;
  const last = rows.at(-1);
  if (first === undefined || last === undefined) return 0;
  const id = runtime.newId("cor");
  const objectKey = `${WORKSPACE_BLOBS.events}${String(workspace.workspaceId)}/${id}.jsonl.gz`;
  const lines = rows.map((row) => `${JSON.stringify(row)}${LINE_END}`).join("");
  const packed = await through(lines, new CompressionStream(FORMAT)).arrayBuffer();
  await bucket.put(objectKey, packed, { httpMetadata: { contentType: "application/gzip" } });
  const ids = rows.map((row) => row.id);
  try {
    await runtime.db.batch([
      workspace.insert(eventArchives, {
        id,
        objectKey,
        events: rows.length,
        bytes: packed.byteLength,
        firstAt: first.createdAt,
        lastAt: last.createdAt,
        ...idRange(ids),
      }),
      // One sent again meanwhile (a replayed dead letter) is still owed, so it stays as well.
      workspace.delete(
        outboxEvents,
        and(inJsonList(outboxEvents.id, ids), isNotNull(outboxEvents.dispatchedAt)),
      ),
    ]);
  } catch (error) {
    // Nothing left the database: the next run writes a new file.
    await bucket.delete(objectKey);
    throw error;
  }
  return rows.length;
}

/** The events of a file, oldest first; none when the file is gone. */
export async function archivedEvents(
  bucket: R2Bucket,
  archive: Pick<ArchiveRow, "objectKey">,
): Promise<OutboxRow[]> {
  const object = await bucket.get(archive.objectKey);
  if (object === null) return [];
  const text = await through(object.body, new DecompressionStream(FORMAT)).text();
  return text
    .split(LINE_END)
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as OutboxRow);
}

/** An older event by its id, with the others of its file; null when no file has it. */
export async function findArchived(
  bucket: R2Bucket,
  workspace: ScopedRepository,
  eventId: string,
): Promise<{ event: OutboxRow; beside: OutboxRow[] } | null> {
  const files = await workspace.select(eventArchives, {
    where: and(gte(eventArchives.lastEventId, eventId), lte(eventArchives.firstEventId, eventId)),
    orderBy: [asc(eventArchives.lastEventId)],
    limit: EVENT_ARCHIVE_LOOKUPS_MAX,
  });
  for (const file of files) {
    const beside = await archivedEvents(bucket, file);
    const event = beside.find((row) => row.id === eventId);
    if (event !== undefined) return { event, beside };
  }
  return null;
}

/**
 * The workspace's files of older events written after the file `after` (all
 * without it), oldest first: their ids start with when they were written.
 */
export async function archivesAfter(
  workspace: ScopedRepository,
  after: string | null,
): Promise<ArchiveRow[]> {
  return await workspace.select(eventArchives, {
    where: after === null ? undefined : gt(eventArchives.id, after),
    orderBy: [asc(eventArchives.id)],
  });
}

/**
 * Deletes the files whose newest event is older than EVENT_RETENTION_DAYS,
 * and any file that old which no row names (a run that stopped half way left
 * it). Answers how many events went.
 */
export async function expireArchives(
  runtime: EventRuntime,
  bucket: R2Bucket,
  workspace: ScopedRepository,
): Promise<number> {
  const cutoff = runtime.now() - EVENT_RETENTION_DAYS * MS_PER_DAY;
  const due = await workspace.select(eventArchives, {
    where: lt(eventArchives.lastAt, cutoff),
    orderBy: [asc(eventArchives.lastAt)],
    limit: R2_DELETE_KEYS_MAX,
  });
  if (due.length > 0) {
    await bucket.delete(due.map((file) => file.objectKey));
    await workspace.delete(
      eventArchives,
      inJsonList(
        eventArchives.id,
        due.map((file) => file.id),
      ),
    );
  }
  // Their names start with the time they were written, so the oldest are listed first.
  const listed = await bucket.list({
    prefix: `${WORKSPACE_BLOBS.events}${String(workspace.workspaceId)}/`,
    limit: R2_DELETE_KEYS_MAX,
  });
  const left = listed.objects.filter((object) => object.uploaded.getTime() < cutoff);
  if (left.length > 0) await bucket.delete(left.map((object) => object.key));
  return due.reduce((total, file) => total + file.events, 0);
}
