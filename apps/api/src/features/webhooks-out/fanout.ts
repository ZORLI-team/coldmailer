/**
 * The delivering handler (AC-F048-1), registered in
 * `src/events/handlers/index.ts` for each type of WEBHOOK_EVENT_TYPES: each
 * active endpoint of the event's workspace that takes the type gets one
 * delivery, tried at once and written with its outcome, a retry when it
 * failed and `webhook.delivered` or `webhook.failed` (caused by the event)
 * in its own batch. An endpoint that already has a delivery of the event
 * is skipped, so a run cut short and redelivered never posts twice; the
 * processed mark does the same for a whole redelivered event.
 */
import type { EventEnvelope } from "@ce/core/events";
import { eq, webhookDeliveries } from "@ce/db";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { isDeliverable } from "./catalog.ts";
import { bodyOf } from "./deliveries.ts";
import { listEndpoints } from "./endpoints.ts";
import { deliverOnce } from "./send.ts";
import { workerWebhookContext, type WebhookContextSource } from "./worker.ts";

export const WEBHOOK_HANDLER = "webhooks.deliver";
const SYSTEM = "system";

export function webhookDeliverer(
  source: WebhookContextSource = workerWebhookContext,
): EventHandler {
  return Object.freeze({
    name: WEBHOOK_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const workspaceId = event.workspaceId;
      if (workspaceId === null || !isDeliverable(event)) return;
      const webhooks = { ...(await source(context.logger)), logger: context.logger };
      const { db } = webhooks.runtime;
      const done = new Set(
        (
          await db
            .forWorkspace(workspaceId)
            .select(webhookDeliveries, { where: eq(webhookDeliveries.eventId, event.id) })
        ).map((row) => row.endpointId),
      );
      const endpoints = (await listEndpoints(db, workspaceId)).filter(
        (endpoint) =>
          endpoint.status === "active" &&
          endpoint.events.includes(event.type) &&
          !done.has(endpoint.id),
      );
      const body = bodyOf(event);
      for (const endpoint of endpoints) {
        const outcome = await deliverOnce(
          webhooks,
          workspaceId,
          endpoint,
          { eventId: event.id, eventType: event.type, body },
          { actor: SYSTEM, correlationId: event.correlationId, causationId: event.id },
        );
        context.logger.info("webhook delivery attempted", { endpointId: endpoint.id, ...outcome });
      }
    },
  } satisfies EventHandler);
}
