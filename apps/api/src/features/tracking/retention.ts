/**
 * Retention of opens and clicks (AC-F046-3): the `tracking_retention` job of
 * the every-minute Cron Trigger takes up to TRACKING_PURGE_WORKSPACES_PER_SWEEP
 * workspaces whose oldest tracking event is due, deletes their events past
 * `expires_at`, and schedules each again at its next expiry (or one
 * retention period on, when none is left, so the entry never has to be
 * removed while another request records a hit).
 *
 * Each row's `expires_at` is set when it is recorded, so the purge also
 * deletes rows older than the workspace's current retention days: lowering
 * the setting removes what is already stored too (CR-139), and
 * `retention-change.ts` brings the workspace's next purge forward.
 */
import { TRACKING_PURGE_WORKSPACES_PER_SWEEP } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_DAY } from "@ce/core/time";
import { asc, eq, lte, or, trackingEvents, trackingExpiry } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { trackingSettingsOf } from "./settings.ts";

export interface PurgeResult {
  readonly workspaces: number;
  readonly deleted: number;
}

async function purgeWorkspace(
  runtime: EventRuntime,
  logger: Logger,
  eventsWorkspaceId: string,
  now: number,
): Promise<number> {
  const workspaceId = parseId(eventsWorkspaceId, "ws");
  const workspace = runtime.db.forWorkspace(workspaceId);
  const { retentionDays } = await trackingSettingsOf(runtime, logger, workspaceId);
  const kept = retentionDays * MS_PER_DAY;
  const [deleted] = await runtime.db.batch([
    workspace.delete(
      trackingEvents,
      or(lte(trackingEvents.expiresAt, now), lte(trackingEvents.occurredAt, now - kept)),
    ),
  ]);
  const [[next], [oldest]] = await runtime.db.batch([
    workspace.select(trackingEvents, { orderBy: [asc(trackingEvents.expiresAt)], limit: 1 }),
    workspace.select(trackingEvents, { orderBy: [asc(trackingEvents.occurredAt)], limit: 1 }),
  ]);
  const later = now + kept;
  const dueAt = Math.min(next?.expiresAt ?? later, (oldest?.occurredAt ?? now) + kept, later);
  await runtime.db.batch([
    runtime.db
      .forInstance()
      .update(trackingExpiry, { dueAt }, eq(trackingExpiry.eventsWorkspaceId, eventsWorkspaceId)),
  ]);
  return deleted.length;
}

/** One run of the retention job. */
export async function purgeExpiredTracking(
  runtime: EventRuntime,
  logger: Logger,
): Promise<PurgeResult> {
  const now = runtime.now();
  const due = await runtime.db.forInstance().select(trackingExpiry, {
    where: lte(trackingExpiry.dueAt, now),
    orderBy: [asc(trackingExpiry.dueAt)],
    limit: TRACKING_PURGE_WORKSPACES_PER_SWEEP,
  });
  let deleted = 0;
  for (const row of due) {
    try {
      deleted += await purgeWorkspace(runtime, logger, row.eventsWorkspaceId, now);
    } catch (error) {
      // One workspace that cannot be purged now is tried again at the next run.
      const { code, kind } = toAppError(error);
      logger.warn("tracking events not purged", { workspaceId: row.eventsWorkspaceId, code, kind });
    }
  }
  if (deleted > 0) logger.info("tracking events purged", { workspaces: due.length, deleted });
  return { workspaces: due.length, deleted };
}
