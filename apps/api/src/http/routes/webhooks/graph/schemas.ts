/** The Graph webhooks' path and answers (F-044). */
import { z } from "@hono/zod-openapi";

export const GRAPH_CHANNELS = Object.freeze(["notifications", "lifecycle"] as const);

export const graphChannelParamsSchema = z.object({
  /** `notifications` is the subscription's notificationUrl, `lifecycle` its lifecycleNotificationUrl. */
  channel: z
    .enum(GRAPH_CHANNELS)
    .openapi({ param: { name: "channel", in: "path" }, example: "notifications" }),
});

export const graphValidationQuerySchema = z.object({
  validationToken: z
    .string()
    .optional()
    .openapi({ param: { name: "validationToken", in: "query" }, example: "Validation: abc" }),
});

export const graphNotificationReceiptSchema = z
  .strictObject({
    received: z.literal(true),
    /** Mailboxes whose sync was told to read their changes now. */
    woken: z.number().int().nonnegative(),
    /** Subscriptions marked for the keeper to reauthorize or make again. */
    recovering: z.number().int().nonnegative(),
    /** Verified notifications about a mailbox that may not sync. */
    ignored: z.number().int().nonnegative(),
  })
  .openapi("GraphNotificationReceipt");
export type GraphNotificationReceipt = z.infer<typeof graphNotificationReceiptSchema>;
