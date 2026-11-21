/**
 * The instance's models (F-026): the instance admin chooses the model every
 * workspace falls back to, for one task or every task, ahead of the
 * built-in Workers AI default (AC-F026-1).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { removeProfile, saveProfile } from "../profiles.ts";
import { actorOf, choiceOf, modelsOf } from "./context.ts";
import { INSTANCE_MODELS_UPDATE } from "./key-routes.ts";
import {
  instancePlaceQuerySchema,
  instanceProfileSchema,
  profileAnswerSchema,
  removedAnswerSchema,
} from "./schemas.ts";

const refused = errorResponse("Missing the `instance_settings.update` permission.");

export const saveInstanceModelProfileRoute = defineRoute({
  permission: INSTANCE_MODELS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/instance/profiles",
    operationId: "saveInstanceModelProfile",
    tags: ["models"],
    summary: "Choose the instance's model, the default of every workspace",
    request: {
      body: { required: true, content: { "application/json": { schema: instanceProfileSchema } } },
    },
    responses: {
      200: {
        description: "The profile as saved.",
        content: { "application/json": { schema: profileAnswerSchema } },
      },
      400: errorResponse("The body is not a model profile."),
      401: errorResponse("Not signed in."),
      403: refused,
      422: errorResponse("The provider is not installed or cannot do what the profile claims."),
    },
  }),
  handler: async (c) => {
    const change = await actorOf(c);
    const { task, ...choice } = c.req.valid("json");
    const place = { level: "instance" as const, scopeId: null, task };
    const profile = await saveProfile(modelsOf(c), null, place, choiceOf(choice), change);
    return c.json({ profile }, 200);
  },
});

export const removeInstanceModelProfileRoute = defineRoute({
  permission: INSTANCE_MODELS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/instance/profiles",
    operationId: "removeInstanceModelProfile",
    tags: ["models"],
    summary: "Remove the instance's model for a task, so the built-in default applies",
    request: { query: instancePlaceQuerySchema },
    responses: {
      200: {
        description: "Whether there was a profile to remove.",
        content: { "application/json": { schema: removedAnswerSchema } },
      },
      401: errorResponse("Not signed in."),
      403: refused,
    },
  }),
  handler: async (c) => {
    const change = await actorOf(c);
    const place = {
      level: "instance" as const,
      scopeId: null,
      task: c.req.valid("query").task ?? null,
    };
    return c.json({ removed: await removeProfile(modelsOf(c), null, place, change) }, 200);
  },
});
