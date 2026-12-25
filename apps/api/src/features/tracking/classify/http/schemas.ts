/** Request and answer schemas of a message's tracking activity (F-047). */
import { TRACKING_LABEL_REASONS, TRACKING_LABELS } from "@ce/core/tracking-signals";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { ACTIVITY_INCLUDES } from "../activity.ts";

export const activityParamsSchema = z.object({
  messageId: z
    .string()
    .regex(idPattern("msg"))
    .openapi({
      param: { name: "messageId", in: "path" },
      example: "msg_01JD0000000000000000000001",
    }),
});

export const activityQuerySchema = z.object({
  include: z
    .enum(ACTIVITY_INCLUDES)
    .default("people")
    .openapi({
      param: { name: "include", in: "query" },
      description:
        "`people` (the default) lists only opens and clicks labelled A person or Likely a person; `all` adds Machine and those not classified yet.",
    }),
});

const activityEventSchema = z
  .object({
    id: z.string(),
    kind: z.enum(["open", "click"]),
    linkPosition: z.number().int().nullable(),
    label: z.enum(TRACKING_LABELS).nullable(),
    reason: z.enum(TRACKING_LABEL_REASONS).nullable(),
    occurredAt: z.number().int(),
  })
  .openapi("TrackingActivityEvent");

export const activitySchema = z
  .object({
    messageId: z.string(),
    include: z.enum(ACTIVITY_INCLUDES),
    opens: z.number().int().nonnegative(),
    clicks: z.number().int().nonnegative(),
    events: z.array(activityEventSchema),
    more: z.boolean(),
  })
  .openapi("TrackingActivity");
