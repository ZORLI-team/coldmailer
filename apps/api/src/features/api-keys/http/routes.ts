/**
 * The API keys API (AC-F048-3), registered at `/v1/api-keys`: list the
 * workspace's keys and the roles a key may take, make a key (answered
 * once; needs a recent sign-in, so a key never makes another), and revoke
 * one. Admins only (`settings.update`).
 */
import { itemsOf } from "../../../http/lists/index.ts";
import { API_KEYS_MAX } from "@ce/core/constants";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { changeOf, webhooksOf } from "../../webhooks-out/http/context.ts";
import { createKey, keyView, listKeys, revokeKey } from "../keys.ts";
import { apiKeyOf } from "../auth.ts";
import { rolesOf } from "../roles.ts";
import {
  apiKeyAnswerSchema,
  apiKeyListSchema,
  keyIdParamsSchema,
  newKeyAnswerSchema,
  newKeySchema,
} from "./schemas.ts";

const TAGS = ["api-keys"];

export const listKeysRoute = defineRoute({
  chooses: itemsOf(apiKeyListSchema),
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listApiKeys",
    tags: TAGS,
    summary: "List the workspace's API keys and the roles a new key may take",
    responses: {
      200: jsonResponse("The keys, oldest first, revoked ones included.", apiKeyListSchema),
      ...signInRefusals(SETTINGS_UPDATE),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await changeOf(c);
    const rows = await listKeys(webhooksOf(c).runtime.db, workspaceId);
    // A key reading the list has no session to read BuildBase's roles with.
    const roles = (await apiKeyOf(c)) === null ? [...(await rolesOf(c)).roles] : [];
    return c.json({ items: rows.map(keyView), max: API_KEYS_MAX, roles }, 200);
  },
});

export const createKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createApiKey",
    tags: TAGS,
    summary: "Make an API key for one role of the workspace",
    description: "Answers the key once; only its hash is kept.",
    request: {
      body: jsonBody(newKeySchema),
    },
    responses: {
      201: jsonResponse("The key's details and the key itself.", newKeyAnswerSchema),
      400: errorResponse("The role is not one the workspace defines."),
      ...signInRefusals(SETTINGS_UPDATE),
      422: errorResponse("The workspace holds the most API keys it may."),
    },
  }),
  handler: async (c) => {
    const change = await changeOf(c);
    const { key, token } = await createKey(
      webhooksOf(c),
      c.req.valid("json"),
      await rolesOf(c),
      change,
    );
    return c.json({ key: keyView(key), token }, 201);
  },
});

export const revokeKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}",
    operationId: "revokeApiKey",
    tags: TAGS,
    summary: "Revoke an API key; it stops working at once",
    request: { params: keyIdParamsSchema },
    responses: {
      200: jsonResponse("The key as revoked.", apiKeyAnswerSchema),
      ...signInRefusals(SETTINGS_UPDATE),
      404: errorResponse("The workspace has no such API key."),
    },
  }),
  handler: async (c) => {
    const { id } = c.req.valid("param");
    const row = await revokeKey(webhooksOf(c), id, await changeOf(c));
    return c.json({ key: keyView(row) }, 200);
  },
});
