/**
 * Retention of the delivery log (T-082, CR-090): the `webhook_retention` job
 * of the every-minute Cron Trigger takes up to
 * WEBHOOK_PURGE_WORKSPACES_PER_SWEEP workspaces whose oldest delivery is due
 * (`webhook_log_expiry`), deletes their deliveries (first attempts and
 * replays alike) made more than WEBHOOK_DELIVERY_RETENTION_DAYS ago with any
 * retry left for them, and schedules each workspace again when its oldest
 * remaining delivery is due (or one retention period on, when none is left,
 * so the entry never has to be removed while a delivery is being made).
 * Retries live for WEBHOOK_OUT_MAX_HOURS, far less than the retention, so a
 * retry is deleted here only when the retry job has not run; one left
 * behind by a deleted delivery is also dropped by the retry job.
 */
import {
  WEBHOOK_DELIVERY_RETENTION_DAYS,
  WEBHOOK_PURGE_WORKSPACES_PER_SWEEP,
} from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { parseId, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_DAY } from "@ce/core/time";
import {
  asc,
  eq,
  inJsonList,
  lte,
  webhookDeliveries,
  webhookLogExpiry,
  webhookRetries,
  type Database,
  type ScopedQuery,
} from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";

const RETENTION_MS = WEBHOOK_DELIVERY_RETENTION_DAYS * MS_PER_DAY;

export interface WebhookPurgeResult {
  readonly workspaces: number;
  readonly deleted: number;
}

/**
 * The schedule entry for a delivery made at `createdAt`, for the delivery's
 * batch: added when the workspace has none. A workspace's existing entry is
 * never later than this, since deliveries are made in time order.
 */
export function logExpiryEntry(
  db: Database,
  workspaceId: Id<"ws">,
  createdAt: number,
): ScopedQuery<unknown> {
  return db
    .forInstance()
    .insert(
      webhookLogExpiry,
      { logWorkspaceId: workspaceId, dueAt: createdAt + RETENTION_MS },
      { ignoreConflicts: true },
    );
}

async function purgeWorkspace(
  runtime: EventRuntime,
  logWorkspaceId: string,
  now: number,
): Promise<number> {
  const { db } = runtime;
  const workspaceId = parseId(logWorkspaceId, "ws");
  const workspace = db.forWorkspace(workspaceId);
  const instance = db.forInstance();
  const [deleted] = await db.batch([
    workspace.delete(webhookDeliveries, lte(webhookDeliveries.createdAt, now - RETENTION_MS)),
  ]);
  const ids = deleted.map((row) => row.id);
  if (ids.length > 0)
    await db.batch([instance.delete(webhookRetries, inJsonList(webhookRetries.deliveryId, ids))]);
  const [oldest] = await workspace.select(webhookDeliveries, {
    orderBy: [asc(webhookDeliveries.createdAt)],
    limit: 1,
  });
  await db.batch([
    instance.update(
      webhookLogExpiry,
      { dueAt: (oldest?.createdAt ?? now) + RETENTION_MS },
      eq(webhookLogExpiry.logWorkspaceId, logWorkspaceId),
    ),
  ]);
  return ids.length;
}

/** One run of the retention job. */
export async function purgeExpiredDeliveries(
  runtime: EventRuntime,
  logger: Logger,
): Promise<WebhookPurgeResult> {
  const now = runtime.now();
  const due = await runtime.db.forInstance().select(webhookLogExpiry, {
    where: lte(webhookLogExpiry.dueAt, now),
    orderBy: [asc(webhookLogExpiry.dueAt)],
    limit: WEBHOOK_PURGE_WORKSPACES_PER_SWEEP,
  });
  let deleted = 0;
  for (const row of due) {
    try {
      deleted += await purgeWorkspace(runtime, row.logWorkspaceId, now);
    } catch (error) {
      // One workspace that cannot be purged now is tried again at the next run.
      const { code, kind } = toAppError(error);
      logger.warn("webhook deliveries not purged", {
        workspaceId: row.logWorkspaceId,
        code,
        kind,
      });
    }
  }
  if (deleted > 0) logger.info("webhook deliveries purged", { workspaces: due.length, deleted });
  return { workspaces: due.length, deleted };
}
