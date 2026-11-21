/** `/v1/saved-views` (F-028): a member's named inbox filters. */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { callerOf } from "../../../http/routes/events/caller.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute } from "../../../http/registry.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { listViews, removeView, saveView } from "../views.ts";
import { inboxNow } from "./context.ts";
import {
  removedSchema,
  viewAnswerSchema,
  viewBodySchema,
  viewListSchema,
  viewParamsSchema,
  viewRecord,
} from "./schemas.ts";
import { THREADS_READ } from "./thread-routes.ts";

async function ownerOf(c: Context<AppEnv>) {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { workspaceId, userId, db: createEventRuntime(c.env, { now: inboxNow }).db };
}

const common = {
  401: errorResponse("Not signed in."),
  403: errorResponse("Missing the `threads.read_shared` permission."),
};

export const listViewsRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listSavedViews",
    tags: ["inbox"],
    summary: "List your saved inbox views",
    responses: {
      200: {
        description: "Your views, by name.",
        content: { "application/json": { schema: viewListSchema } },
      },
      ...common,
    },
  }),
  handler: async (c) => {
    const { db, ...owner } = await ownerOf(c);
    return c.json({ items: (await listViews(db, owner)).map(viewRecord) }, 200);
  },
});

export const saveViewRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "put",
    path: "/{name}",
    operationId: "saveSavedView",
    tags: ["inbox"],
    summary: "Save an inbox view under a name, replacing one of the same name",
    request: {
      params: viewParamsSchema,
      body: { required: true, content: { "application/json": { schema: viewBodySchema } } },
    },
    responses: {
      200: {
        description: "The saved view.",
        content: { "application/json": { schema: viewAnswerSchema } },
      },
      400: errorResponse("The name or the filters are invalid."),
      ...common,
    },
  }),
  handler: async (c) => {
    const { db, ...owner } = await ownerOf(c);
    const row = await saveView(db, owner, {
      name: c.req.valid("param").name,
      filters: c.req.valid("json").filters,
    });
    return c.json({ view: viewRecord(row) }, 200);
  },
});

export const removeViewRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "delete",
    path: "/{name}",
    operationId: "removeSavedView",
    tags: ["inbox"],
    summary: "Remove one of your saved inbox views",
    request: { params: viewParamsSchema },
    responses: {
      200: {
        description: "Whether there was such a view.",
        content: { "application/json": { schema: removedSchema } },
      },
      400: errorResponse("The name is invalid."),
      ...common,
    },
  }),
  handler: async (c) => {
    const { db, ...owner } = await ownerOf(c);
    return c.json({ removed: await removeView(db, owner, c.req.valid("param").name) }, 200);
  },
});
