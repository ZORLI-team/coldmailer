/**
 * The purge of archived workspaces (CR-123, DATA-2). Archiving a workspace
 * (BuildBase's `workspace.deleted`) retires its mailbox credentials at once
 * (`features/mailboxes/retire.ts`) and keeps everything else untouched for
 * ARCHIVED_WORKSPACE_RETENTION_DAYS, so the archive can still be undone.
 * After that the `archived_workspace_purge` job of the every-minute Cron
 * Trigger deletes the rest: each minute it visits the workspaces whose place
 * in the directory falls on that minute (each one once an hour), and for an
 * archived workspace past its retention deletes up to
 * ARCHIVED_WORKSPACE_PURGE_ROWS rows from every workspace table, its
 * instance-wide index rows (address, recheck, reminder, app-link, webhook
 * retry and the tracking and webhook expiry rows naming it; its tracking
 * hostnames are let go by the tracking-domain recheck, which deletes them at
 * Cloudflare first) and a page of its R2 objects (under each of WORKSPACE_BLOBS).
 * When nothing is left, the workspace record goes last, with an instance
 * audit entry `workspace.purged`; the directory entry stays, so the
 * BuildBase id is never provisioned again. The instance's suppression list
 * keeps the addresses that opted out: honouring an opt-out outlives a
 * workspace.
 */
import {
  ARCHIVED_WORKSPACE_PURGE_ROWS,
  ARCHIVED_WORKSPACE_RETENTION_DAYS,
  R2_DELETE_KEYS_MAX,
} from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MINUTES_PER_HOUR, MS_PER_DAY } from "@ce/core/time";
import {
  and,
  auditLog,
  autoApprovalRules,
  draftReminders,
  eq,
  mailboxAppLinks,
  ne,
  placeMarks,
  placementChecks,
  sendingDomainRechecks,
  sequenceAddresses,
  settings,
  trackingExpiry,
  webhookLogExpiry,
  webhookRetries,
  workspaceTables,
  type ScopedQuery,
} from "@ce/db";
import { WORKSPACE_BLOBS, workerBlobs, type BlobsSource } from "../config/index.ts";
import type { EventRuntime } from "../events/runtime.ts";
import { workspaceRecord, WORKSPACE_SECTION } from "../platform/provisioning/records.ts";
import { workspaceIds } from "./event-retention.ts";

export interface ArchivedPurge {
  readonly purged: number;
  readonly rows: number;
}

/** The workspace's rows, a part of each table: answers how many went and whether some are left. */
async function purgeRows(runtime: EventRuntime, workspaceId: Id<"ws">) {
  const workspace = runtime.db.forWorkspace(workspaceId);
  const instance = runtime.db.forInstance();
  const limit = ARCHIVED_WORKSPACE_PURGE_ROWS;
  const queries: ScopedQuery<unknown[]>[] = workspaceTables().map(({ table }) =>
    workspace.deleteSome(
      table,
      limit,
      table === settings ? ne(settings.section, WORKSPACE_SECTION) : undefined,
    ),
  );
  queries.push(
    instance.deleteSome(
      sequenceAddresses,
      limit,
      eq(sequenceAddresses.enrollmentWorkspaceId, workspaceId),
    ),
    instance.deleteSome(
      sendingDomainRechecks,
      limit,
      eq(sendingDomainRechecks.domainWorkspaceId, workspaceId),
    ),
    instance.deleteSome(placementChecks, limit, eq(placementChecks.testWorkspaceId, workspaceId)),
    instance.deleteSome(draftReminders, limit, eq(draftReminders.draftWorkspaceId, workspaceId)),
    instance.deleteSome(
      autoApprovalRules,
      limit,
      eq(autoApprovalRules.rulesWorkspaceId, workspaceId),
    ),
    instance.deleteSome(
      mailboxAppLinks,
      limit,
      eq(mailboxAppLinks.mailboxWorkspaceId, workspaceId),
    ),
    instance.deleteSome(webhookRetries, limit, eq(webhookRetries.deliveryWorkspaceId, workspaceId)),
    instance.deleteSome(trackingExpiry, limit, eq(trackingExpiry.eventsWorkspaceId, workspaceId)),
    // Deleting the rows above marked them again (CR-230).
    workspace.deleteSome(placeMarks, limit),
    instance.deleteSome(webhookLogExpiry, limit, eq(webhookLogExpiry.logWorkspaceId, workspaceId)),
  );
  const results: unknown[][] = await runtime.db.batch(queries);
  return {
    rows: results.reduce((sum, rows) => sum + rows.length, 0),
    left: results.some((rows) => rows.length >= limit),
  };
}

/** A page of the workspace's R2 objects under each prefix; answers whether some are left. */
async function purgeBlobs(bucket: R2Bucket, workspaceId: Id<"ws">): Promise<boolean> {
  let left = false;
  for (const prefix of Object.values(WORKSPACE_BLOBS)) {
    const page = await bucket.list({
      prefix: `${prefix}${workspaceId}/`,
      limit: R2_DELETE_KEYS_MAX,
    });
    const keys = page.objects.map((object) => object.key);
    if (keys.length > 0) await bucket.delete(keys);
    left ||= page.truncated;
  }
  return left;
}

/** The workspace record goes last, with the instance's audit entry. */
async function forget(runtime: EventRuntime, workspaceId: Id<"ws">, logger: Logger) {
  const workspace = runtime.db.forWorkspace(workspaceId);
  await runtime.db.batch([
    workspace.delete(settings, and(eq(settings.section, WORKSPACE_SECTION))),
    runtime.db.forInstance().insert(auditLog, {
      actor: "system",
      action: "workspace.purged",
      subject: `workspace:${workspaceId}`,
      before: null,
      after: null,
      correlationId: logger.correlationId,
    }),
  ]);
  logger.info("archived workspace purged", { workspaceId });
}

/** Purges what it can of one archived workspace; answers rows deleted, and whether it is gone. */
export async function purgeWorkspace(
  runtime: EventRuntime,
  bucket: R2Bucket,
  workspaceId: Id<"ws">,
  logger: Logger,
): Promise<{ rows: number; gone: boolean }> {
  const { rows, left } = await purgeRows(runtime, workspaceId);
  const blobsLeft = await purgeBlobs(bucket, workspaceId);
  if (left || blobsLeft) return { rows, gone: false };
  await forget(runtime, workspaceId, logger);
  return { rows, gone: true };
}

/** Whether the workspace is archived and past its retention. */
async function isDue(runtime: EventRuntime, workspaceId: Id<"ws">): Promise<boolean> {
  const stored = await workspaceRecord(runtime.db, workspaceId);
  if (stored === null || stored.record.status !== "archived") return false;
  const archivedAt = stored.record.archivedAt ?? runtime.now();
  return archivedAt + ARCHIVED_WORKSPACE_RETENTION_DAYS * MS_PER_DAY <= runtime.now();
}

export function archivedWorkspacePurge(source: BlobsSource = workerBlobs) {
  return async (runtime: EventRuntime, logger: Logger): Promise<ArchivedPurge> => {
    const minute = new Date(runtime.now()).getUTCMinutes();
    const due = (await workspaceIds(runtime)).filter((_, at) => at % MINUTES_PER_HOUR === minute);
    let purged = 0;
    let rows = 0;
    for (const workspaceId of due) {
      try {
        if (!(await isDue(runtime, workspaceId))) continue;
        const outcome = await purgeWorkspace(runtime, await source.blobs(), workspaceId, logger);
        rows += outcome.rows;
        if (outcome.gone) purged += 1;
      } catch (error) {
        logger.warn("archived workspace purge skipped a workspace", {
          code: toAppError(error).code,
        });
      }
    }
    return { purged, rows };
  };
}
