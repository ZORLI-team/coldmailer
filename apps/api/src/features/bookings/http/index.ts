/**
 * The booking connections API (CR-158), registered at
 * `/v1/booking-connections` in `src/http/routes/index.ts`: list the
 * workspace's Cal.com and Calendly connections, add one (needs a recent
 * sign-in) and remove one.
 */
import { BOOKING_CONNECTIONS_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { SETTINGS_READ, SETTINGS_UPDATE } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  missingPermission,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import {
  connectCalcom,
  connectCalendly,
  deliveryUrl,
  listConnections,
  removeConnection,
  type ConnectionRow,
} from "../connections.ts";
import { apiBaseOf, bookingsOf, changeOf } from "./context.ts";
import {
  connectionIdParamsSchema,
  connectionListSchema,
  newConnectionAnswerSchema,
  newConnectionSchema,
  removedConnectionSchema,
} from "./schemas.ts";

const TAGS = ["bookings"];
const mayChange = missingPermission(SETTINGS_UPDATE);

function viewOf(row: ConnectionRow, apiBase: string) {
  const { id, provider, label, lastReceivedAt, createdAt, createdBy } = row;
  const url = deliveryUrl(apiBase, row.workspaceId as Id<"ws">, id);
  return { id, provider, label, url, lastReceivedAt, createdAt, createdBy };
}

export const listBookingConnectionsRoute = defineRoute({
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listBookingConnections",
    tags: TAGS,
    summary: "List the workspace's Cal.com and Calendly connections",
    responses: {
      200: jsonResponse("The connections, oldest first.", connectionListSchema),
      ...signInRefusals(SETTINGS_READ),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await changeOf(c);
    const rows = await listConnections(bookingsOf(c).runtime.db, workspaceId);
    const apiBase = apiBaseOf(c);
    return c.json(
      { items: rows.map((row) => viewOf(row, apiBase)), max: BOOKING_CONNECTIONS_MAX },
      200,
    );
  },
});

export const addBookingConnectionRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "addBookingConnection",
    tags: TAGS,
    summary: "Connect Cal.com or Calendly, so booked meetings are marked by themselves",
    description:
      "For Cal.com, answers the address and secret to paste into Cal.com's webhook settings; the " +
      "secret is never shown again. For Calendly, subscribes to the bookings of the account the " +
      "token belongs to.",
    request: {
      body: jsonBody(newConnectionSchema),
    },
    responses: {
      201: jsonResponse("The connection, and Cal.com's secret.", newConnectionAnswerSchema),
      400: errorResponse("The request is not a connection this API offers."),
      401: NOT_SIGNED_IN,
      403: mayChange,
      409: errorResponse("This Calendly account is already connected."),
      422: errorResponse(
        "Calendly refused the token or lacks a scope, or the workspace holds the most connections it may.",
      ),
      503: errorResponse("Calendly could not be reached."),
    },
  }),
  handler: async (c) => {
    const input = c.req.valid("json");
    const context = bookingsOf(c);
    const change = await changeOf(c);
    const apiBase = apiBaseOf(c);
    if (input.provider === "calendly") {
      const row = await connectCalendly(context, { token: input.token, apiBase }, change);
      return c.json({ connection: viewOf(row, apiBase), secret: null }, 201);
    }
    const { connection, secret } = await connectCalcom(context, input, change);
    return c.json({ connection: viewOf(connection, apiBase), secret }, 201);
  },
});

export const removeBookingConnectionRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}",
    operationId: "removeBookingConnection",
    tags: TAGS,
    summary: "Remove a booking connection and its secrets",
    description: "Meetings it recorded stay. A Calendly subscription is ended at Calendly.",
    request: { params: connectionIdParamsSchema },
    responses: {
      200: jsonResponse("The connection is gone.", removedConnectionSchema),
      401: NOT_SIGNED_IN,
      403: mayChange,
      404: errorResponse("The workspace has no such booking connection."),
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    await removeConnection(bookingsOf(c), id, await changeOf(c));
    return c.json({ removed: id }, 200);
  },
});

export const bookingConnectionRoutes: readonly ApiRoute[] = [
  listBookingConnectionsRoute,
  addBookingConnectionRoute,
  removeBookingConnectionRoute,
];
