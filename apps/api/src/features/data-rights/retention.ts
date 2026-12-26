/**
 * The lifetime of workspace export files (T-069, CR-095): the
 * `export_retention` job of the every-minute Cron Trigger runs at the top of
 * each hour, lists the zips under `exports/` in R2 and deletes those written
 * more than EXPORT_RETENTION_DAYS ago, then clears each export's `object_key`
 * so its row says the file is gone (a download answers
 * `data_rights.export_not_ready`; ask for a new export). The row itself and
 * its audit entries stay. Exports are few, so one run handles every listing
 * page; a key that does not look like an export's is left alone.
 */
import { EXPORT_RETENTION_DAYS, R2_DELETE_KEYS_MAX } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { isId, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_DAY } from "@ce/core/time";
import { and, dataExports, eq, isNotNull } from "@ce/db";
import { workerEnv } from "../../config/index.ts";
import type { EventRuntime } from "../../events/runtime.ts";

const EXPORTS_PREFIX = "exports/";
const EXPORT_KEY = /^exports\/([^/]+)\/([^/]+)\.zip$/;

export interface ExportRetentionDeps {
  readonly blobs: () => Promise<R2Bucket>;
}

const workerBlobs: ExportRetentionDeps = {
  blobs: async () => (await workerEnv()).BLOBS,
};

export interface ExpiredExports {
  /** False when the run was not at the top of an hour, so nothing was looked at. */
  readonly ran: boolean;
  readonly deleted: number;
}

/** The export zips in `bucket` written before `cutoff`. */
async function expiredKeys(bucket: R2Bucket, cutoff: number): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await bucket.list({
      prefix: EXPORTS_PREFIX,
      limit: R2_DELETE_KEYS_MAX,
      ...(cursor === undefined ? {} : { cursor }),
    });
    for (const object of page.objects)
      if (EXPORT_KEY.test(object.key) && object.uploaded.getTime() < cutoff) keys.push(object.key);
    if (!page.truncated) return keys;
    cursor = page.cursor;
  }
}

/** Clears the export's `object_key` once its zip is gone. */
async function forget(runtime: EventRuntime, key: string): Promise<void> {
  const [, workspaceId, exportId] = EXPORT_KEY.exec(key) ?? [];
  if (!isId(workspaceId, "ws") || !isId(exportId, "evt")) return;
  const workspace = runtime.db.forWorkspace(workspaceId);
  await runtime.db.batch([
    workspace.update(
      dataExports,
      { objectKey: null },
      and(eq(dataExports.id, exportId), eq(dataExports.objectKey, key)),
    ),
  ]);
}

/** Deletes the workspace's export zips before their time: they hold the person being deleted (CR-223). */
export async function deleteExports(
  runtime: EventRuntime,
  blobs: R2Bucket,
  workspaceId: Id<"ws">,
): Promise<void> {
  const workspace = runtime.db.forWorkspace(workspaceId);
  const written = isNotNull(dataExports.objectKey);
  const rows = await workspace.select(dataExports, { where: written });
  const keys = rows.flatMap(({ objectKey }) => objectKey ?? []);
  for (let at = 0; at < keys.length; at += R2_DELETE_KEYS_MAX)
    await blobs.delete(keys.slice(at, at + R2_DELETE_KEYS_MAX));
  if (keys.length > 0) await workspace.update(dataExports, { objectKey: null }, written);
}

/** The retention job; `deps` stands in for R2 in tests. */
export function exportExpirer(deps: ExportRetentionDeps = workerBlobs) {
  return async function expireExports(
    runtime: EventRuntime,
    logger: Logger,
  ): Promise<ExpiredExports> {
    const now = runtime.now();
    if (new Date(now).getUTCMinutes() !== 0) return { ran: false, deleted: 0 };
    const bucket = await deps.blobs();
    const keys = await expiredKeys(bucket, now - EXPORT_RETENTION_DAYS * MS_PER_DAY);
    for (let at = 0; at < keys.length; at += R2_DELETE_KEYS_MAX)
      await bucket.delete(keys.slice(at, at + R2_DELETE_KEYS_MAX));
    for (const key of keys) {
      try {
        await forget(runtime, key);
      } catch (error) {
        // The zip is gone either way; a row not updated now still answers "not ready" on download.
        const { code, kind } = toAppError(error);
        logger.warn("expired export row not updated", { code, kind });
      }
    }
    if (keys.length > 0) logger.info("expired exports deleted", { deleted: keys.length });
    return { ran: true, deleted: keys.length };
  };
}
