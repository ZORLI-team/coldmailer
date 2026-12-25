/**
 * A workspace's provider apps (F-017): `GET /v1/provider-apps` lists its own
 * apps, then the instance's (AC-F017-3), with redirect URI and health;
 * `POST` adds a workspace app and `PATCH /{id}` edits or disables one
 * (AC-F017-1). Changes hold a client secret, so they need a recent sign-in.
 */
import { createRoute } from "@hono/zod-openapi";
import { parseId } from "@ce/core/ids";
import { SETTINGS_READ, SETTINGS_UPDATE } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { listForWorkspace } from "../list.ts";
import { providerAppsOf } from "./context.ts";
import { addFor, updateFor } from "./operations.ts";
import {
  newProviderAppSchema,
  providerAppAnswerSchema,
  providerAppChangesSchema,
  providerAppListSchema,
  providerAppParamsSchema,
} from "./schemas.ts";

const answer = (description: string) => ({
  description,
  content: { "application/json": { schema: providerAppAnswerSchema } },
});

export const listProviderAppsRoute = defineRoute({
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listProviderApps",
    tags: ["provider-apps"],
    summary: "List the provider apps this workspace may use",
    description:
      "The workspace's own Google apps by name, then the instance's, each with " +
      "the redirect URI to register and its health.",
    responses: {
      200: jsonResponse("The workspace's apps, then the instance's.", providerAppListSchema),
      ...signInRefusals(SETTINGS_READ),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await callerOf(c);
    const context = providerAppsOf(c);
    const items = await listForWorkspace(context, workspaceId);
    return c.json({ items, redirectUri: context.redirectUri }, 200);
  },
});

export const addProviderAppRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "addProviderApp",
    tags: ["provider-apps"],
    summary: "Add a provider app to this workspace",
    request: {
      body: jsonBody(newProviderAppSchema),
    },
    responses: {
      201: answer("The app as the list shows it; the secret only masked."),
      400: errorResponse("The details do not fit the provider."),
      401: NOT_SIGNED_IN,
      403: errorResponse("Missing `settings.update`, or the sign-in is not recent enough."),
      409: errorResponse("Another app here has this name."),
      422: errorResponse("The workspace holds the most provider apps it may."),
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await callerOf(c);
    return c.json({ providerApp: await addFor(c, workspaceId, c.req.valid("json")) }, 201);
  },
});

export const updateProviderAppRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "patch",
    path: "/{id}",
    operationId: "updateProviderApp",
    tags: ["provider-apps"],
    summary: "Edit, disable or enable one of this workspace's provider apps",
    request: {
      params: providerAppParamsSchema,
      body: jsonBody(providerAppChangesSchema),
    },
    responses: {
      200: answer("The app after the change."),
      400: errorResponse("The details do not fit the provider."),
      401: NOT_SIGNED_IN,
      403: errorResponse("Missing `settings.update`, or the sign-in is not recent enough."),
      404: errorResponse(
        "This workspace has no such app (instance apps are the instance admin's).",
      ),
      409: errorResponse("Another app here has this name."),
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await callerOf(c);
    const id = parseId(c.req.valid("param").id, "app");
    return c.json({ providerApp: await updateFor(c, workspaceId, id, c.req.valid("json")) }, 200);
  },
});
