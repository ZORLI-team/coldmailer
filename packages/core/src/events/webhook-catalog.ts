/**
 * Outgoing webhook events (F-048, built by T-061), spread into
 * `MAIL_EVENT_CATALOG` through `notification-catalog.ts` (`catalog.ts` is at
 * its line limit). One event per delivery that ends: delivered (the
 * endpoint answered 2xx) or failed (no 2xx within WEBHOOK_OUT_MAX_HOURS).
 * Ids and the HTTP status only, never the body sent or answered. Subject:
 * `webhook:<endpoint id>`. Topic: `delivery`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const delivery = {
  deliveryId: idSchema("dlv"),
  endpointId: idSchema("whk"),
  /** The event delivered (a test delivery's own id). */
  eventId: idSchema("evt"),
  attempts: z.number().int().positive(),
  /** The last answer's HTTP status; null when there was none. */
  responseStatus: z.number().int().nullable(),
  /** True for a delivery a person replayed. */
  replay: z.boolean(),
};

export const WEBHOOK_EVENTS = Object.freeze({
  /** A delivery got a 2xx answer. */
  webhookDelivered: defineEvent("webhook.delivered", 1, z.strictObject(delivery), {
    topic: "delivery",
  }),
  /** A delivery got no 2xx answer within WEBHOOK_OUT_MAX_HOURS, or its endpoint was turned off. */
  webhookFailed: defineEvent(
    "webhook.failed",
    1,
    z.strictObject({
      ...delivery,
      /** 0 when the endpoint was turned off before the first attempt. */
      attempts: z.number().int().nonnegative(),
      reason: z.enum(["gave_up", "endpoint_disabled"]),
      error: z
        .string()
        .regex(/^[a-z][a-z0-9_]*$/)
        .nullable(),
    }),
    { topic: "delivery" },
  ),
});
