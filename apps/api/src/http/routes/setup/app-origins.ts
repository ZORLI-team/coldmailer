/**
 * `PUT /v1/setup/app-origins`: saves the exact origins the app is served from
 * (D-024), in place of the default derived from the API's address. Each must
 * be an https origin on the API's registrable domain (AC-F007-4), and a list
 * that leaves out the browser's own origin is refused, since saving it would
 * lock this page out. An empty list goes back to the default. Open to the
 * holder of the setup code until the first admin signs in, then only to an
 * instance admin, like the rest of setup.
 */
import { DEFAULT_BUILDBASE_SERVER_URL } from "@ce/core/deployment";
import { AppError } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import { isWebOrigin, readRuntimeConfig, sameSite } from "../../../config/index.ts";
import { SETUP_ERRORS } from "../../../platform/setup/index.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { setupAccess } from "./access.ts";
import { appOriginsBodySchema, setupAnswerSchema } from "./schemas.ts";

export const saveAppOriginsRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "put",
    path: "/app-origins",
    operationId: "saveSetupAppOrigins",
    tags: ["setup"],
    summary: "Save the origins the app is served from",
    request: {
      body: { required: true, content: { "application/json": { schema: appOriginsBodySchema } } },
    },
    responses: {
      200: {
        description: "Saved; they apply from the next request.",
        content: { "application/json": { schema: setupAnswerSchema } },
      },
      400: errorResponse("The body is not valid."),
      401: errorResponse("The setup code is wrong, or nobody is signed in."),
      403: errorResponse(
        "The setup code stopped working, the caller is not an instance admin, or an admin's sign-in is not recent enough.",
      ),
      409: errorResponse("Setup changed at the same time; load it again and retry."),
      422: errorResponse(
        "An origin is not an https origin on the API's domain, or the list leaves out this page's own.",
      ),
    },
  }),
  handler: async (c) => {
    const body = c.req.valid("json");
    const access = await setupAccess(c, body.token, true);
    const apiHost = new URL(c.req.url).hostname;
    const origins = body.origins.map((origin) => origin.replace(/\/+$/, ""));
    const invalid = origins.filter(
      (origin) => !isWebOrigin(origin) || !sameSite(new URL(origin).hostname, apiHost),
    );
    if (invalid.length > 0)
      throw new AppError(SETUP_ERRORS.appOriginsInvalid, { details: { origins: invalid } });
    const caller = c.req.header("Origin");
    if (origins.length > 0 && caller !== undefined && !origins.includes(caller))
      throw new AppError(SETUP_ERRORS.appOriginsExcludeCaller, { details: { origin: caller } });
    await access.setup.saveAppOrigins(origins, access.actor);
    // The new list applies from the next request; answer the policy it makes.
    const next = readRuntimeConfig(c.env, DEFAULT_BUILDBASE_SERVER_URL, {
      requestUrl: c.req.url,
      savedAppOrigins: origins,
    });
    const policy = next.ok ? next.config.appOriginPolicy : (next.appOriginPolicy ?? null);
    const status = await access.setup.status(access.stored, policy);
    return c.json({ setup: status, via: access.actor.via }, 200);
  },
});
