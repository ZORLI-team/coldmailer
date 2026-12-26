/**
 * The `event_archive` job of the every-minute Cron Trigger (CR-231): each
 * workspace once an hour, at the minute its place in the directory falls on,
 * moves its events older than EVENT_LIVE_DAYS from the database to files in
 * R2 (`events/archive.ts`), at most EVENT_ARCHIVE_PARTS_MAX files a run. An
 * event a dead letter waits on, or the outbox sweep still owes, stays, and
 * nothing moves while an export of the workspace is being written. In
 * hour EVENT_PURGE_HOUR_UTC the files past EVENT_RETENTION_DAYS go.
 */
import {
  EVENT_ARCHIVE_PARTS_MAX,
  EVENT_ARCHIVE_ROWS,
  EVENT_LIVE_DAYS,
  EVENT_PURGE_HOUR_UTC,
  EXPORT_HOLDS_EVENTS_HOURS,
} from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MINUTES_PER_HOUR, MS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import { and, dataExports, deadLetters, eq, gt, isNull, type ScopedRepository } from "@ce/db";
import { workerBlobs, type BlobsSource } from "../config/index.ts";
import { archivePart, expireArchives } from "../events/archive.ts";
import type { EventRuntime } from "../events/runtime.ts";
import { workspaceIds } from "./event-retention.ts";

export interface EventArchiving {
  readonly archived: number;
  readonly expired: number;
}

/** Whether an export of the workspace is part way: an event moved now could fall between two of its zips (CR-234). */
async function exporting(workspace: ScopedRepository, now: number): Promise<boolean> {
  const rows = await workspace.select(dataExports, {
    where: and(
      eq(dataExports.status, "pending"),
      gt(dataExports.createdAt, now - EXPORT_HOLDS_EVENTS_HOURS * MS_PER_HOUR),
    ),
    limit: 1,
  });
  return rows.length > 0;
}

/** Moves what it may of one workspace's older events; answers how many. */
export async function archiveWorkspace(
  runtime: EventRuntime,
  bucket: R2Bucket,
  workspaceId: Id<"ws">,
): Promise<number> {
  const workspace = runtime.db.forWorkspace(workspaceId);
  if (await exporting(workspace, runtime.now())) return 0;
  const cutoff = runtime.now() - EVENT_LIVE_DAYS * MS_PER_DAY;
  const waiting = await workspace.select(deadLetters, { where: isNull(deadLetters.replayedAt) });
  const kept = waiting.map((letter) => letter.eventId);
  let archived = 0;
  for (let part = 0; part < EVENT_ARCHIVE_PARTS_MAX; part += 1) {
    const moved = await archivePart(runtime, bucket, workspace, cutoff, kept);
    archived += moved;
    if (moved < EVENT_ARCHIVE_ROWS) break;
  }
  return archived;
}

export function eventArchiver(source: BlobsSource = workerBlobs) {
  return async (runtime: EventRuntime, logger: Logger): Promise<EventArchiving> => {
    const now = new Date(runtime.now());
    const due = (await workspaceIds(runtime)).filter(
      (_, at) => at % MINUTES_PER_HOUR === now.getUTCMinutes(),
    );
    let archived = 0;
    let expired = 0;
    for (const workspaceId of due) {
      try {
        const bucket = await source.blobs();
        archived += await archiveWorkspace(runtime, bucket, workspaceId);
        if (now.getUTCHours() === EVENT_PURGE_HOUR_UTC)
          expired += await expireArchives(runtime, bucket, runtime.db.forWorkspace(workspaceId));
      } catch (error) {
        logger.warn("event archive skipped a workspace", { code: toAppError(error).code });
      }
    }
    if (archived > 0 || expired > 0) logger.info("older events moved", { archived, expired });
    return { archived, expired };
  };
}
