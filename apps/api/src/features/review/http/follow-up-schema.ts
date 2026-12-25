/** The later emails of a campaign as Review shows them under the first one (CR-197). */
import { z } from "@hono/zod-openapi";

export const followUpsSchema = z
  .array(
    z.object({
      position: z.number().int().openapi({ description: "2 for the first follow-up." }),
      delayDays: z.number().int(),
      subject: z.string().nullable(),
      body: z.string(),
    }),
  )
  .openapi({
    description:
      "The campaign's later emails to them, sent while nobody answers; empty when no campaign sends it.",
  });
