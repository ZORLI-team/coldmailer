/** Request and answer schemas of `/v1/booking-connections` (CR-158). */
import { SCHEDULING_PROVIDERS } from "@ce/adapters/scheduling";
import { BOOKING_LABEL_MAX_CHARACTERS } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

export const connectionIdParamsSchema = z.object({
  id: z
    .string()
    .regex(idPattern("bkc"))
    .openapi({ param: { name: "id", in: "path" }, example: "bkc_01JD0000000000000000000001" }),
});

export const newConnectionSchema = z
  .discriminatedUnion("provider", [
    z.strictObject({
      provider: z.literal("calcom"),
      label: z.string().trim().min(1).max(BOOKING_LABEL_MAX_CHARACTERS).openapi({
        description: "Whose Cal.com this is, such as a person's or a team's name.",
        example: "Dana's Cal.com",
      }),
    }),
    z.strictObject({
      provider: z.literal("calendly"),
      token: z
        .string()
        .trim()
        .min(1)
        .max(4096)
        .openapi({
          description:
            "A Calendly personal access token with the scopes `users:read`, " +
            "`scheduled_events:read` and `webhooks:write`. Kept encrypted and never answered.",
        }),
    }),
  ])
  .openapi("NewBookingConnection");

export const connectionSchema = z
  .object({
    id: z.string(),
    provider: z.enum(SCHEDULING_PROVIDERS),
    label: z.string(),
    url: z.string().openapi({ description: "Where the tool posts its bookings." }),
    lastReceivedAt: z.number().int().nullable().openapi({
      description: "When a signed delivery last arrived; null while none has.",
    }),
    createdAt: z.number().int(),
    createdBy: z.string(),
  })
  .openapi("BookingConnection");

export const connectionListSchema = z
  .object({ items: z.array(connectionSchema), max: z.number().int() })
  .openapi("BookingConnectionList");

export const newConnectionAnswerSchema = z
  .object({
    connection: connectionSchema,
    secret: z.string().nullable().openapi({
      description: "The secret to paste into Cal.com, shown only now; null for Calendly.",
    }),
  })
  .openapi("NewBookingConnectionAnswer");

export const removedConnectionSchema = z
  .object({ removed: z.string() })
  .openapi("RemovedBookingConnection");
