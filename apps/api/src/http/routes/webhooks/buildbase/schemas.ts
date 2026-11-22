/** Bodies and answers of BuildBase's webhook routes (F-012). */
import { z } from "@hono/zod-openapi";

export const receiptSchema = z
  .strictObject({
    received: z.literal(true),
    /**
     * `provisioned`, `archived`, `member_changed`; `unchanged` (already so);
     * `duplicate` (this delivery was handled before); `ignored` (an event we
     * do not act on, or a workspace we never provisioned).
     */
    outcome: z.enum([
      "provisioned",
      "archived",
      "member_changed",
      "unchanged",
      "ignored",
      "duplicate",
    ]),
  })
  .openapi("WebhookReceipt");

export const webhookSecretBodySchema = z
  .strictObject({
    /** The signing secret the BuildBase console shows for this endpoint. */
    secret: z.string().trim().min(1),
  })
  .openapi("WebhookSecretBody");

export const webhookSecretAnswerSchema = z
  .strictObject({
    secret: z.strictObject({
      name: z.string(),
      /** The last 4 characters only (AC-F008-2). */
      masked: z.string(),
      updatedAt: z.number().int(),
      updatedBy: z.string().nullable(),
    }),
  })
  .openapi("WebhookSecret");
