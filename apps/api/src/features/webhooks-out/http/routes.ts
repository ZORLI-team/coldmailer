/**
 * The webhook endpoints API (F-048), registered at `/v1/webhook-endpoints`:
 * list the workspace's endpoints and the event types offered, add one (its
 * signing secret is answered once; needs a recent sign-in), change or turn
 * one off, remove one, and send a test delivery. Admins only
 * (`settings.update`).
 */
import { WEBHOOK_ENDPOINTS_MAX } from "@ce/core/constants";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, requireRecentSignInFor } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { WEBHOOK_EVENT_TYPES } from "../catalog.ts";
import { addEndpoint, listEndpoints, removeEndpoint, updateEndpoint } from "../endpoints.ts";
import { deliveryView, endpointView } from "../list.ts";
import { sendTestDelivery } from "../send.ts";
import { changeOf, webhooksOf } from "./context.ts";
import {
  deliveryAnswerSchema,
  endpointAnswerSchema,
  endpointChangesSchema,
  endpointIdParamsSchema,
  endpointListSchema,
  newEndpointAnswerSchema,
  newEndpointSchema,
  removedEndpointSchema,
} from "./schemas.ts";

export const WEBHOOKS_PERMISSION = "settings.update";

const TAGS = ["webhooks"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const common = {
  401: errorResponse("Not signed in."),
  403: errorResponse("Missing the `settings.update` permission."),
};
const notFound = errorResponse("The workspace has no such webhook endpoint.");

export const listEndpointsRoute = defineRoute({
  permission: WEBHOOKS_PERMISSION,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listWebhookEndpoints",
    tags: TAGS,
    summary: "List the workspace's webhook endpoints and the event types offered",
    responses: { 200: json("The endpoints, oldest first.", endpointListSchema), ...common },
  }),
  handler: async (c) => {
    const { workspaceId } = await changeOf(c);
    const rows = await listEndpoints(webhooksOf(c).runtime.db, workspaceId);
    return c.json(
      {
        items: rows.map(endpointView),
        max: WEBHOOK_ENDPOINTS_MAX,
        events: [...WEBHOOK_EVENT_TYPES],
      },
      200,
    );
  },
});

export const addEndpointRoute = defineRoute({
  permission: WEBHOOKS_PERMISSION,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "addWebhookEndpoint",
    tags: TAGS,
    summary: "Add a webhook endpoint",
    description: "Answers the endpoint's signing secret, which is never shown again.",
    request: {
      body: { required: true, content: { "application/json": { schema: newEndpointSchema } } },
    },
    responses: {
      201: json("The endpoint and its signing secret.", newEndpointAnswerSchema),
      400: errorResponse("Not an https address, or an event type not offered."),
      ...common,
      422: errorResponse("The workspace holds the most webhook endpoints it may."),
    },
  }),
  handler: async (c) => {
    const { endpoint, secret } = await addEndpoint(
      webhooksOf(c),
      c.req.valid("json"),
      await changeOf(c),
    );
    return c.json({ endpoint: endpointView(endpoint), secret }, 201);
  },
});

export const updateEndpointRoute = defineRoute({
  permission: WEBHOOKS_PERMISSION,
  route: createRoute({
    method: "patch",
    path: "/{id}",
    operationId: "updateWebhookEndpoint",
    tags: TAGS,
    summary: "Change a webhook endpoint, or turn it off or on",
    description:
      "Changing `url` needs a recent sign-in, as adding an endpoint does: the delivery log can be replayed to the new address.",
    request: {
      params: endpointIdParamsSchema,
      body: { required: true, content: { "application/json": { schema: endpointChangesSchema } } },
    },
    responses: {
      200: json("The endpoint as changed.", endpointAnswerSchema),
      400: errorResponse("Not an https address, or an event type not offered."),
      ...common,
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    const changes = c.req.valid("json");
    if (changes.url !== undefined) await requireRecentSignInFor(c);
    const row = await updateEndpoint(webhooksOf(c), id, changes, await changeOf(c));
    return c.json({ endpoint: endpointView(row) }, 200);
  },
});

export const removeEndpointRoute = defineRoute({
  permission: WEBHOOKS_PERMISSION,
  route: createRoute({
    method: "delete",
    path: "/{id}",
    operationId: "removeWebhookEndpoint",
    tags: TAGS,
    summary: "Remove a webhook endpoint, its secret and its delivery log",
    request: { params: endpointIdParamsSchema },
    responses: {
      200: json("The endpoint is gone.", removedEndpointSchema),
      ...common,
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    await removeEndpoint(webhooksOf(c), id, await changeOf(c));
    return c.json({ removed: id }, 200);
  },
});

export const testEndpointRoute = defineRoute({
  permission: WEBHOOKS_PERMISSION,
  route: createRoute({
    method: "post",
    path: "/{id}/test",
    operationId: "testWebhookEndpoint",
    tags: TAGS,
    summary: "Send a signed `webhook.test` delivery to the endpoint now",
    request: { params: endpointIdParamsSchema },
    responses: {
      200: json("The delivery and how the endpoint answered.", deliveryAnswerSchema),
      ...common,
      404: notFound,
      409: errorResponse("The endpoint is turned off."),
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    const delivery = await sendTestDelivery(webhooksOf(c), id, await changeOf(c));
    return c.json({ delivery: deliveryView(delivery) }, 200);
  },
});
