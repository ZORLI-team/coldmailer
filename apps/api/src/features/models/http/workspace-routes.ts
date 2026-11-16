/**
 * A workspace's models (F-026): `GET /v1/models` answers what Settings:
 * models shows; `PUT /v1/models/profiles` saves the model for one slot (the
 * workspace, or one campaign, mailbox or member, for one task or every
 * task) and `DELETE` removes it, so the next level applies (AC-F026-1).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { removeProfile, saveProfile } from "../profiles.ts";
import { overviewOf } from "../view.ts";
import { changeOf, choiceOf, modelsOf } from "./context.ts";
import {
  overviewSchema,
  profileAnswerSchema,
  profilePlaceQuerySchema,
  removedAnswerSchema,
  workspaceProfileSchema,
} from "./schemas.ts";

export const MODELS_READ = "settings.read";
export const MODELS_UPDATE = "settings.update";

export const getModelsRoute = defineRoute({
  permission: MODELS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "getModels",
    tags: ["models"],
    summary: "What models this workspace uses, the providers it may use, and this month's spend",
    responses: {
      200: {
        description: "Providers, profiles, the model of each task, and usage.",
        content: { "application/json": { schema: overviewSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `settings.read` permission."),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await changeOf(c);
    return c.json(await overviewOf(modelsOf(c), workspaceId), 200);
  },
});

export const saveModelProfileRoute = defineRoute({
  permission: MODELS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/profiles",
    operationId: "saveModelProfile",
    tags: ["models"],
    summary: "Choose the model for the workspace, a campaign, a mailbox or a member",
    request: {
      body: { required: true, content: { "application/json": { schema: workspaceProfileSchema } } },
    },
    responses: {
      200: {
        description: "The profile as saved.",
        content: { "application/json": { schema: profileAnswerSchema } },
      },
      400: errorResponse("The body is not a model profile."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `settings.update` permission."),
      404: errorResponse("The workspace has no such mailbox."),
      422: errorResponse(
        "The provider is not installed, cannot do what the profile claims, or members may not use it.",
      ),
    },
  }),
  handler: async (c) => {
    const change = await changeOf(c);
    const { level, scopeId, task, ...choice } = c.req.valid("json");
    const profile = await saveProfile(
      modelsOf(c),
      change.workspaceId,
      { level, scopeId, task },
      choiceOf(choice),
      change,
    );
    return c.json({ profile }, 200);
  },
});

export const removeModelProfileRoute = defineRoute({
  permission: MODELS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/profiles",
    operationId: "removeModelProfile",
    tags: ["models"],
    summary: "Remove the model chosen for one slot, so the next level applies",
    request: { query: profilePlaceQuerySchema },
    responses: {
      200: {
        description: "Whether there was a profile to remove.",
        content: { "application/json": { schema: removedAnswerSchema } },
      },
      400: errorResponse("The slot is not valid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `settings.update` permission."),
    },
  }),
  handler: async (c) => {
    const change = await changeOf(c);
    const { level, scopeId, task } = c.req.valid("query");
    const removed = await removeProfile(
      modelsOf(c),
      change.workspaceId,
      { level, scopeId: scopeId ?? null, task: task ?? null },
      change,
    );
    return c.json({ removed }, 200);
  },
});
