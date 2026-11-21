/**
 * The instance's provider apps, which every workspace may use (F-017), for
 * the instance admin: `GET /v1/provider-apps/instance` lists them with
 * mailboxes counted in every workspace, `POST` adds one and
 * `PATCH /instance/{id}` edits or disables one. Changes need a recent sign-in.
 */
import { createRoute } from "@hono/zod-openapi";
import { parseId } from "@ce/core/ids";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { listForInstance } from "../list.ts";
import { providerAppsOf } from "./context.ts";
import { addFor, updateFor } from "./operations.ts";
import {
  newProviderAppSchema,
  providerAppAnswerSchema,
  providerAppChangesSchema,
  providerAppListSchema,
  providerAppParamsSchema,
} from "./schemas.ts";

export const INSTANCE_PROVIDER_APPS_READ = "instance_settings.read";
export const INSTANCE_PROVIDER_APPS_UPDATE = "instance_settings.update";

const answer = (description: string) => ({
  description,
  content: { "application/json": { schema: providerAppAnswerSchema } },
});

export const listInstanceProviderAppsRoute = defineRoute({
  permission: INSTANCE_PROVIDER_APPS_READ,
  route: createRoute({
    method: "get",
    path: "/instance",
    operationId: "listInstanceProviderApps",
    tags: ["provider-apps"],
    summary: "List the instance's provider apps",
    responses: {
      200: {
        description: "The instance's apps by name, with health across every workspace.",
        content: { "application/json": { schema: providerAppListSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin."),
    },
  }),
  handler: async (c) => {
    const context = providerAppsOf(c);
    const items = await listForInstance(context);
    return c.json({ items, redirectUri: context.redirectUri }, 200);
  },
});

export const addInstanceProviderAppRoute = defineRoute({
  permission: INSTANCE_PROVIDER_APPS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/instance",
    operationId: "addInstanceProviderApp",
    tags: ["provider-apps"],
    summary: "Add a provider app every workspace may use",
    request: {
      body: { required: true, content: { "application/json": { schema: newProviderAppSchema } } },
    },
    responses: {
      201: answer("The app; the secret only masked."),
      400: errorResponse("The details do not fit the provider."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin, or the sign-in is not recent enough."),
      409: errorResponse("Another instance app has this name."),
      422: errorResponse("The instance holds the most provider apps it may."),
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => c.json({ providerApp: await addFor(c, null, c.req.valid("json")) }, 201),
});

export const updateInstanceProviderAppRoute = defineRoute({
  permission: INSTANCE_PROVIDER_APPS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "patch",
    path: "/instance/{id}",
    operationId: "updateInstanceProviderApp",
    tags: ["provider-apps"],
    summary: "Edit, disable or enable an instance provider app",
    request: {
      params: providerAppParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: providerAppChangesSchema } },
      },
    },
    responses: {
      200: answer("The app after the change."),
      400: errorResponse("The details do not fit the provider."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin, or the sign-in is not recent enough."),
      404: errorResponse("The instance has no such app."),
      409: errorResponse("Another instance app has this name."),
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const id = parseId(c.req.valid("param").id, "app");
    return c.json({ providerApp: await updateFor(c, null, id, c.req.valid("json")) }, 200);
  },
});
