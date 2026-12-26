/**
 * The instance's Cloudflare for SaaS setup (AC-F045-1), for the instance
 * admin: read it, save the zone and API token (tested against Cloudflare
 * first; a secret, so with a recent sign-in), or disconnect.
 */
import { createRoute } from "@hono/zod-openapi";
import { INSTANCE_SETTINGS_READ, INSTANCE_SETTINGS_UPDATE } from "@ce/core/permissions";
import {
  jsonBody,
  NOT_SIGNED_IN,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { connectSaas, disconnectSaas, saasConnection } from "../cloudflare/setup.ts";
import { actorOf, trackingOf } from "./context.ts";
import { saasConnectionSchema, saasSetupSchema } from "./schemas.ts";

const connection = (description: string) => ({
  description,
  content: { "application/json": { schema: saasConnectionSchema } },
});
const stale = errorResponse(
  "Missing `instance_settings.update`, or the sign-in is not recent enough.",
);

export const readSetupRoute = defineRoute({
  permission: INSTANCE_SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/setup",
    operationId: "getTrackingDomainsSetup",
    tags: ["tracking-domains"],
    summary: "Read the instance's Cloudflare for SaaS setup for tracking domains",
    responses: {
      200: connection("The zone, the CNAME target and the token, masked."),
      ...signInRefusals(INSTANCE_SETTINGS_READ),
    },
  }),
  handler: async (c) => {
    await actorOf(c);
    return c.json(await saasConnection(trackingOf(c)), 200);
  },
});

export const saveSetupRoute = defineRoute({
  permission: INSTANCE_SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/setup",
    operationId: "saveTrackingDomainsSetup",
    tags: ["tracking-domains"],
    summary: "Connect the Cloudflare for SaaS zone that carries tracking domains",
    description:
      "Reads the zone and its fallback origin with the token first; the token is kept in the vault and shown only masked.",
    request: {
      body: jsonBody(saasSetupSchema),
    },
    responses: {
      200: connection("The setup is saved."),
      400: errorResponse("Not a zone id, or the CNAME target is not a hostname."),
      401: NOT_SIGNED_IN,
      403: stale,
      422: errorResponse("Cloudflare refused the token, or the zone has no fallback origin."),
      502: errorResponse("Cloudflare did not answer."),
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) =>
    c.json(
      await connectSaas(trackingOf(c), c.req.valid("json"), await actorOf(c), {
        host: new URL(c.req.url).hostname.toLowerCase(),
        env: c.env,
      }),
      200,
    ),
});

export const forgetSetupRoute = defineRoute({
  permission: INSTANCE_SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/setup",
    operationId: "forgetTrackingDomainsSetup",
    tags: ["tracking-domains"],
    summary: "Disconnect Cloudflare for SaaS: forget the token and the zone",
    responses: {
      200: connection("Nothing is kept; tracking domains cannot be added or checked."),
      401: NOT_SIGNED_IN,
      403: stale,
    },
  }),
  handler: async (c) => c.json(await disconnectSaas(trackingOf(c), await actorOf(c)), 200),
});
