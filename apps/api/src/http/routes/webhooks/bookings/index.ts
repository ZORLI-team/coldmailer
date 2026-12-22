/**
 * The scheduling tools' webhook (CR-158), registered in
 * `src/http/routes/index.ts`. Public, because Cal.com and Calendly sign
 * instead of signing in: the signature is checked before the body is read
 * (CL-SEC-03), so the route declares no body schema.
 */
import type { Id } from "@ce/core/ids";
import { createRoute, z } from "@hono/zod-openapi";
import { bookingContextFor, receiveBooking } from "../../../../features/bookings/index.ts";
import { defineRoute, PUBLIC, type ApiRoute } from "../../../registry.ts";
import { errorResponse } from "../../platform/error-schema.ts";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";

const paramsSchema = z.object({
  workspaceId: z
    .string()
    .regex(new RegExp(`^ws_${ULID}$`))
    .openapi({
      param: { name: "workspaceId", in: "path" },
      example: "ws_01JD0000000000000000000001",
    }),
  connectionId: z
    .string()
    .regex(new RegExp(`^bkc_${ULID}$`))
    .openapi({
      param: { name: "connectionId", in: "path" },
      example: "bkc_01JD0000000000000000000001",
    }),
});

const receiptSchema = z.strictObject({ received: z.literal(true) }).openapi("BookingReceipt");

export const receiveBookingRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/{workspaceId}/{connectionId}",
    operationId: "receiveBooking",
    tags: ["webhooks"],
    summary: "Receive a booking from Cal.com or Calendly",
    description:
      "The tool's own webhook body, signed with the connection's secret in " +
      "`X-Cal-Signature-256` (Cal.com) or `Calendly-Webhook-Signature` (Calendly). A booking by " +
      "someone the workspace knows marks a meeting as booked and stops the emails to their company.",
    request: { params: paramsSchema },
    responses: {
      200: {
        description: "The delivery was verified, and acted on or acknowledged.",
        content: { "application/json": { schema: receiptSchema } },
      },
      400: errorResponse("The delivery is signed, but is not a booking this tool sends."),
      401: errorResponse("The delivery is not signed with this connection's secret."),
      404: errorResponse("No booking connection has this address."),
    },
  }),
  handler: async (c) => {
    const { workspaceId, connectionId } = c.req.valid("param");
    await receiveBooking(bookingContextFor(c.env, c.get("logger")), {
      workspaceId: workspaceId as Id<"ws">,
      connectionId,
      correlationId: c.get("correlationId"),
      headers: c.req.raw.headers,
      body: await c.req.text(),
    });
    return c.json({ received: true as const }, 200);
  },
});

export const bookingWebhookRoutes: readonly ApiRoute[] = [receiveBookingRoute];
