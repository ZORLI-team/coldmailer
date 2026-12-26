/** Request and answer schemas of `/v1/tracking` (F-046). */
import { TRACKING_UNTRACKED_LINKS_MAX } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { untrackedLinkSchema } from "../settings.ts";

export const campaignParamsSchema = z.object({
  campaignId: z
    .string()
    .regex(idPattern("cmp"))
    .openapi({
      param: { name: "campaignId", in: "path" },
      example: "cmp_01JD0000000000000000000001",
    }),
});

export const stepParamsSchema = z.object({
  sequenceId: z
    .string()
    .regex(idPattern("seq"))
    .openapi({
      param: { name: "sequenceId", in: "path" },
      example: "seq_01JD0000000000000000000001",
    }),
  position: z.coerce
    .number()
    .int()
    .positive()
    .openapi({ param: { name: "position", in: "path" }, example: 1 }),
});

const switchSchema = z.boolean().nullable();

export const controlChangeSchema = z
  .strictObject({
    opens: switchSchema.openapi({
      description:
        "Track opens (the open image, only in emails with an HTML part and never for recipients in TRACKING_BLOCKED_COUNTRIES); null follows the level above.",
    }),
    clicks: switchSchema.openapi({
      description: "Track clicks (rewritten links); null follows the level above.",
    }),
    untrackedLinks: z
      .array(untrackedLinkSchema)
      .max(TRACKING_UNTRACKED_LINKS_MAX)
      .default([])
      .openapi({
        description: "Links never rewritten here: a URL, or a URL prefix ending in `*`.",
        example: ["https://cal.example/*"],
      }),
  })
  .openapi("TrackingControlChange");

export const controlSchema = z
  .object({
    target: z.enum(["campaign", "step"]),
    campaignId: z.string().nullable(),
    sequenceId: z.string().nullable(),
    position: z.number().int().nullable(),
    version: z
      .number()
      .int()
      .nullable()
      .describe("The sequence version the step's controls belong to; null for a campaign."),
    opens: switchSchema,
    clicks: switchSchema,
    untrackedLinks: z.array(z.string()),
    updatedBy: z.string(),
    updatedAt: z.number().int(),
  })
  .openapi("TrackingControl");

export const controlAnswerSchema = z
  .object({ control: controlSchema })
  .openapi("TrackingControlAnswer");

export const controlListSchema = z
  .object({ controls: z.array(controlSchema) })
  .openapi("TrackingControlList");
