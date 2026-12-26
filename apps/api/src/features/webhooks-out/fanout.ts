/**
 * The delivering handler (AC-F048-1), registered in
 * `src/events/handlers/index.ts` for each type of WEBHOOK_EVENT_TYPES: each
 * active endpoint of the event's workspace that takes the type gets one
 * delivery, tried at once and written with its outcome, a retry when it
 * failed and `webhook.delivered` or `webhook.failed` (caused by the event)
 * in its own batch. An endpoint that already has a delivery of the event
 * is skipped, so a run cut short and redelivered never posts twice; the
 * processed mark does the same for a whole redelivered event. A triage
 * outcome read in a member's private mailbox is that member's alone
 * (AC-F013-4, CR-139): it never goes to the workspace's endpoints. An
 * endpoint that keeps failing is not posted to here (`health.ts`).
 */
import type { EventEnvelope } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import { and, eq, isNull, resourceScopes, webhookDeliveries } from "@ce/db";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { MAILBOX_RESOURCE } from "../mailboxes/model.ts";
import { isDeliverable } from "./catalog.ts";
import { bodyOf } from "./deliveries.ts";
import { listEndpoints } from "./endpoints.ts";
import { isFailing } from "./health.ts";
import { deliverOnce, queueDelivery } from "./send.ts";
import { workerWebhookContext, type WebhookContextSource } from "./worker.ts";

export const WEBHOOK_HANDLER = "webhooks.deliver";
const SYSTEM = "system";

/** Whether `event` is a triage outcome of a mailbox only its owner may read. */
async function fromPrivateMailbox(
  context: HandlerContext,
  workspaceId: Id<"ws">,
  event: EventEnvelope,
): Promise<boolean> {
  const mailboxId = event.payload["mailboxId"];
  if (event.type !== "triage.completed" || typeof mailboxId !== "string") return false;
  const [scope] = await context.repository.select(resourceScopes, {
    where: and(
      eq(resourceScopes.resourceType, MAILBOX_RESOURCE),
      eq(resourceScopes.resourceId, mailboxId),
    ),
    limit: 1,
  });
  return scope?.scope !== "shared";
}

export function webhookDeliverer(
  source: WebhookContextSource = workerWebhookContext,
): EventHandler {
  return Object.freeze({
    name: WEBHOOK_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const workspaceId = event.workspaceId;
      if (workspaceId === null || !isDeliverable(event)) return;
      if (await fromPrivateMailbox(context, workspaceId, event)) return;
      const webhooks = { ...(await source(context.logger)), logger: context.logger };
      const { db } = webhooks.runtime;
      const done = new Set(
        (
          await db.forWorkspace(workspaceId).select(webhookDeliveries, {
            // First deliveries only: a replay has one, and the index holds those (CR-229).
            where: and(eq(webhookDeliveries.eventId, event.id), isNull(webhookDeliveries.replayOf)),
          })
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
        if (isFailing(endpoint)) {
          const input = { eventId: event.id, eventType: event.type, body };
          const id = await queueDelivery(webhooks, workspaceId, endpoint, input);
          context.logger.info("webhook delivery left to the retry job", {
            endpointId: endpoint.id,
            id,
          });
          continue;
        }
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
