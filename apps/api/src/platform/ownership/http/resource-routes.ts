/**
 * `GET /v1/resources?type=` (AC-F013-1): the resources of a kind the caller
 * may see, with what they may see of each, a page at a time.
 * `PUT /v1/resources/{type}/{id}/scope` (AC-F013-2): the owner shares or
 * un-shares a resource in place; un-sharing is refused while a campaign
 * uses it.
 */
import { createRoute } from "@hono/zod-openapi";
import { RESOURCES_READ, RESOURCES_SHARE } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { changeScope } from "../sharing.ts";
import { RESOURCES, visibleResources } from "../store.ts";
import {
  resourceAnswerSchema,
  resourcePageSchema,
  resourceParamsSchema,
  resourceQuerySchema,
  resourceRecord,
  scopeBodySchema,
  visibleRecord,
  RESOURCE_FIELDS,
} from "./schemas.ts";
import { viewerOf } from "./viewer.ts";
import { listRead } from "../../../http/lists/index.ts";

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
      200: jsonResponse(
        "A page of resources, by id, with what you may see of each.",
        resourcePageSchema,
      ),
      400: errorResponse("The kind or the cursor is invalid."),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const query = c.req.valid("query");
    const { db } = createEventRuntime(c.env);
    const read = listRead(RESOURCES, query, RESOURCE_FIELDS);
    const { items, ...next } = await visibleResources(db, viewer, {
      type: query.type,
      read,
    });
    return c.json({ items: read.trim(items.map(visibleRecord)), ...next }, 200);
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
      body: jsonBody(scopeBodySchema),
    },
    responses: {
      200: jsonResponse(
        "The resource with its new scope; the same resource, not a copy.",
        resourceAnswerSchema,
      ),
      400: errorResponse("The kind, id or scope is invalid."),
      401: NOT_SIGNED_IN,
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
