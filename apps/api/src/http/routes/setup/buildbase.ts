/**
 * `POST /v1/setup/buildbase`: tests BuildBase details with BuildBase, then
 * saves the secrets to the vault and the public ids to the setup state
 * (AC-F009-2). The first save finishes setup and opens the other routes
 * (AC-F009-1). Rerunning it later needs an instance admin (AC-F009-4).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { assertRecoveryScope, buildBaseAccess, statusOf } from "./access.ts";
import { buildBaseBodySchema, setupAnswerSchema } from "./schemas.ts";

export const saveBuildBaseRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/buildbase",
    operationId: "saveSetupBuildBase",
    tags: ["setup"],
    summary: "Test and save BuildBase details",
    request: {
      body: { required: true, content: { "application/json": { schema: buildBaseBodySchema } } },
    },
    responses: {
      200: {
        description: "BuildBase accepted the details and they are saved.",
        content: { "application/json": { schema: setupAnswerSchema } },
      },
      400: errorResponse("The body is not valid."),
      401: errorResponse("The setup code is wrong, or nobody is signed in."),
      403: errorResponse(
        "The setup code stopped working (after the first admin only SETUP_TOKEN opens this route), or the caller is not an instance admin, or an admin's sign-in is not recent enough.",
      ),
      409: errorResponse("Setup changed at the same time; load it again and retry."),
      422: errorResponse("BuildBase refused the details; `details.fields` names which."),
      503: errorResponse(
        "MASTER_KEY is not usable, no setup code exists, or BuildBase did not answer.",
      ),
    },
  }),
  handler: async (c) => {
    const body = c.req.valid("json");
    const access = await buildBaseAccess(c, body.token, body.recover === true);
    if (access.actor.via === "token") assertRecoveryScope(access.stored, body.buildbase);
    const returnUrl = signInReturnUrl(c.req.header("origin"), c.req.url);
    const stored = await access.setup.saveBuildBase(body.buildbase, access.actor, returnUrl);
    const status = await statusOf(c, { ...access, stored });
    return c.json({ setup: status, via: access.actor.via }, 200);
  },
});

/**
 * The address BuildBase sends people back to after signing in: the app's
 * `/sign-in` page, which is what the setup page tells the admin to register
 * and what the app's own sign-in uses. The setup page calls from the app's
 * origin, so its Origin header names it; without one (a script) the API's
 * own origin stands in.
 */
export function signInReturnUrl(origin: string | undefined, requestUrl: string): string {
  if (origin && URL.canParse(origin)) {
    const parsed = new URL(origin);
    if (parsed.protocol === "https:" || parsed.protocol === "http:")
      return new URL("/sign-in", parsed.origin).toString();
  }
  return new URL("/sign-in", requestUrl).toString();
}
