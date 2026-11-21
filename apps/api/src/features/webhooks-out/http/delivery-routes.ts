/**
 * The delivery log (AC-F048-2), under `/v1/webhook-endpoints/{id}`: an
 * endpoint's deliveries, newest first, and replaying any of them now (the
 * same event id and body, as a new delivery). Admins only.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { requireEndpoint } from "../endpoints.ts";
import { WEBHOOK_ERRORS } from "../errors.ts";
import { deliveryView, listDeliveries } from "../list.ts";
import { replayDelivery, requireDelivery } from "../send.ts";
import { AppError } from "@ce/core/errors";
import { changeOf, webhooksOf } from "./context.ts";
import { WEBHOOKS_PERMISSION } from "./routes.ts";
import {
  deliveriesQuerySchema,
  deliveryAnswerSchema,
  deliveryListSchema,
  endpointIdParamsSchema,
  replayParamsSchema,
} from "./schemas.ts";

const TAGS = ["webhooks"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const common = {
  401: errorResponse("Not signed in."),
  403: errorResponse("Missing the `settings.update` permission."),
  404: errorResponse("The workspace has no such webhook endpoint or delivery."),
};

export const listDeliveriesRoute = defineRoute({
  permission: WEBHOOKS_PERMISSION,
  route: createRoute({
    method: "get",
    path: "/{id}/deliveries",
    operationId: "listWebhookDeliveries",
    tags: TAGS,
    summary: "List an endpoint's deliveries, newest first",
    request: { params: endpointIdParamsSchema, query: deliveriesQuerySchema },
    responses: { 200: json("One page of the delivery log.", deliveryListSchema), ...common },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    const { before } = c.req.valid("query");
    const { workspaceId } = await changeOf(c);
    const { db } = webhooksOf(c).runtime;
    await requireEndpoint(db, workspaceId, id);
    return c.json(await listDeliveries(db, workspaceId, id, before), 200);
  },
});

export const replayDeliveryRoute = defineRoute({
  permission: WEBHOOKS_PERMISSION,
  route: createRoute({
    method: "post",
    path: "/{id}/deliveries/{deliveryId}/replay",
    operationId: "replayWebhookDelivery",
    tags: TAGS,
    summary: "Send a delivery again now, with the same event id and body",
    request: { params: replayParamsSchema },
    responses: {
      200: json("The new delivery and how the endpoint answered.", deliveryAnswerSchema),
      ...common,
      409: errorResponse("The endpoint is turned off."),
    },
  }),
  handler: async (c) => {
    const { id, deliveryId } = c.req.valid("param");
    const context = webhooksOf(c);
    const change = await changeOf(c);
    const original = await requireDelivery(context, change.workspaceId, deliveryId);
    if (original.endpointId !== id)
      throw new AppError(WEBHOOK_ERRORS.notFound, { details: { id: deliveryId } });
    const delivery = await replayDelivery(context, deliveryId, change);
    return c.json({ delivery: deliveryView(delivery) }, 200);
  },
});
