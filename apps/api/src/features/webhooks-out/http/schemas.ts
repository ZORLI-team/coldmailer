/** Request and answer schemas of `/v1/webhook-endpoints` (F-048). */
import { webhookDeliveries } from "@ce/db";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { WEBHOOK_EVENT_TYPES } from "../catalog.ts";
import { listAnswer, listQuery, itemFields } from "../../../http/lists/index.ts";
import { DELIVERIES } from "../list.ts";

export const endpointIdParamsSchema = z.object({
  id: z
    .string()
    .regex(idPattern("whk"))
    .openapi({ param: { name: "id", in: "path" }, example: "whk_01JD0000000000000000000001" }),
});

export const replayParamsSchema = endpointIdParamsSchema.extend({
  deliveryId: z
    .string()
    .regex(idPattern("dlv"))
    .openapi({
      param: { name: "deliveryId", in: "path" },
      example: "dlv_01JD0000000000000000000001",
    }),
});

const url = z.string().trim().min(1).max(2048).openapi({
  description: "Where deliveries are posted: an https address.",
  example: "https://hooks.example.com/email-events",
});
const description = z
  .string()
  .max(200)
  .openapi({ description: "A note, such as what receives it." });
const events = z
  .array(z.string())
  .min(1)
  .max(WEBHOOK_EVENT_TYPES.length)
  .openapi({ description: "The event types it takes.", example: ["triage.completed"] });

export const newEndpointSchema = z
  .strictObject({ url, description: description.optional(), events })
  .openapi("NewWebhookEndpoint");

export const endpointChangesSchema = z
  .strictObject({
    url: url.optional(),
    description: description.optional(),
    events: events.optional(),
    enabled: z.boolean().optional().openapi({ description: "False stops new deliveries." }),
  })
  .openapi("WebhookEndpointChanges");

export const endpointSchema = z
  .object({
    id: z.string(),
    url: z.string(),
    description: z.string(),
    events: z.array(z.string()),
    enabled: z.boolean(),
    failingSince: z.number().int().nullable().openapi({
      description:
        "Since when every delivery has failed; null after a success. New deliveries then wait for the retry job.",
    }),
    disabledReason: z.enum(["failing"]).nullable().openapi({
      description:
        "`failing` when it was turned off for failing WEBHOOK_OUT_MAX_HOURS; turn it on again to resume.",
    }),
    secretLast4: z.string().openapi({ description: "The signing secret's last 4 characters." }),
    createdAt: z.number().int(),
    createdBy: z.string(),
  })
  .openapi("WebhookEndpoint");

export const endpointListSchema = z
  .object({
    items: z.array(endpointSchema),
    max: z.number().int(),
    events: z
      .array(z.enum(WEBHOOK_EVENT_TYPES))
      .openapi({ description: "The event types offered." }),
  })
  .openapi("WebhookEndpointList");

export const endpointAnswerSchema = z
  .object({ endpoint: endpointSchema })
  .openapi("WebhookEndpointAnswer");

export const newEndpointAnswerSchema = z
  .object({
    endpoint: endpointSchema,
    secret: z.string().openapi({
      description: "The signing secret. Shown only now: keep it where the receiver can read it.",
    }),
  })
  .openapi("NewWebhookEndpointAnswer");

export const removedEndpointSchema = z
  .object({ removed: z.string() })
  .openapi("RemovedWebhookEndpoint");

export const deliverySchema = z
  .object({
    id: z.string(),
    endpointId: z.string(),
    eventId: z.string().openapi({ description: "The event delivered; a replay keeps it." }),
    eventType: z.string(),
    status: z.enum(["pending", "retrying", "delivered", "failed"]),
    attempts: z.number().int(),
    responseStatus: z.number().int().nullable(),
    error: z.string().nullable(),
    createdAt: z.number().int(),
    lastAttemptAt: z.number().int().nullable(),
    nextAttemptAt: z.number().int().nullable(),
    deliveredAt: z.number().int().nullable(),
    replayOf: z.string().nullable().openapi({ description: "The delivery this one replays." }),
  })
  .openapi("WebhookDelivery");

export const deliveryListSchema = listAnswer("WebhookDeliveryList", deliverySchema, z.string(), {
  countable: true,
});

export const DELIVERY_FIELDS = itemFields(deliverySchema, { table: webhookDeliveries });
export const deliveriesQuerySchema = z.object(listQuery(DELIVERIES, DELIVERY_FIELDS));

export const deliveryAnswerSchema = z
  .object({ delivery: deliverySchema })
  .openapi("WebhookDeliveryAnswer");
