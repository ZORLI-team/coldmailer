/**
 * `GET /v1/resources?type=` (AC-F013-1): the resources of a kind the caller
 * may see, with what they may see of each, a page at a time.
 * `PUT /v1/resources/{type}/{id}/scope` (AC-F013-2): the owner shares or
 * un-shares a resource in place; un-sharing is refused while a campaign
 * uses it.
 */
import { createRoute } from "@hono/zod-openapi";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { changeScope } from "../sharing.ts";
import { visibleResources } from "../store.ts";
import {
  resourceAnswerSchema,
  resourcePageSchema,
  resourceParamsSchema,
  resourceQuerySchema,
  resourceRecord,
  scopeBodySchema,
  visibleRecord,
} from "./schemas.ts";
import { viewerOf } from "./viewer.ts";

export const RESOURCES_READ = "resources.read";
export const RESOURCES_SHARE = "resources.share";

export const listResourcesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listResources",
    tags: ["ownership"],
    summary: "List the resources of a kind you may see",
    request: { query: resourceQuerySchema },
    responses: {
      200: {
        description: "A page of resources, by id, with what you may see of each.",
        content: { "application/json": { schema: resourcePageSchema } },
      },
      400: errorResponse("The kind or the cursor is invalid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `resources.read` permission."),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const { type, after } = c.req.valid("query");
    const { db } = createEventRuntime(c.env);
    const page = await visibleResources(db, viewer, type, after ?? null);
    return c.json({ items: page.items.map(visibleRecord), next: page.next }, 200);
  },
});

export const shareResourceRoute = defineRoute({
  permission: RESOURCES_SHARE,
  route: createRoute({
    method: "put",
    path: "/{type}/{id}/scope",
    operationId: "changeResourceScope",
    tags: ["ownership"],
    summary: "Share or un-share a resource you own",
    request: {
      params: resourceParamsSchema,
      body: { required: true, content: { "application/json": { schema: scopeBodySchema } } },
    },
    responses: {
      200: {
        description: "The resource with its new scope; the same resource, not a copy.",
        content: { "application/json": { schema: resourceAnswerSchema } },
      },
      400: errorResponse("The kind, id or scope is invalid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `resources.share` permission, or not the owner."),
      404: errorResponse("There is no such resource you may see."),
      409: errorResponse("A campaign uses it, or it changed since it was loaded."),
      422: errorResponse("This kind of resource cannot take that scope."),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const { type, id } = c.req.valid("param");
    const { db } = createEventRuntime(c.env);
    const row = await changeScope(db, {
      viewer,
      resource: { resourceType: type, resourceId: id },
      scope: c.req.valid("json").scope,
      correlationId: c.get("correlationId"),
    });
    return c.json({ resource: resourceRecord(row) }, 200);
  },
});
