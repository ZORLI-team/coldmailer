/**
 * Brings a workspace's next tracking purge forward when its `tracking`
 * settings change (CR-139): lowering `retentionDays` must also remove the
 * opens and clicks already stored past the new period, and the purge job
 * only visits a workspace once its `tracking_expiry` row is due. A change at
 * the instance level makes every workspace due. Running twice only moves the
 * due time to the same moment again, so the handler is idempotent.
 */
import { EVENT_CATALOG, type EventEnvelope } from "@ce/core/events";
import { parseWith } from "@ce/core/validation";
import { and, eq, gt, trackingExpiry } from "@ce/db";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import { TRACKING_SETTINGS_SECTION } from "./settings.ts";

export const TRACKING_RETENTION_HANDLER = "tracking.retention_rescheduler";

async function workerRuntime(): Promise<EventRuntime> {
  const env = await workerEnv();
  return createEventRuntime(env);
}

export function retentionRescheduler(
  runtimeOf: () => Promise<EventRuntime> = workerRuntime,
): EventHandler {
  return Object.freeze({
    name: TRACKING_RETENTION_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(EVENT_CATALOG.settingChanged.schema, event.payload, {
        source: "setting.changed payload",
      });
      if (payload.section !== TRACKING_SETTINGS_SECTION) return;
      const now = context.now();
      const runtime = await runtimeOf();
      const later = gt(trackingExpiry.dueAt, now);
      const where =
        event.workspaceId === null
          ? later
          : and(eq(trackingExpiry.eventsWorkspaceId, event.workspaceId), later);
      await runtime.db.batch([
        runtime.db.forInstance().update(trackingExpiry, { dueAt: now }, where),
      ]);
    },
  } satisfies EventHandler);
}
