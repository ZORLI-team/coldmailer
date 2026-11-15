/**
 * `POST /v1/setup/buildbase`: tests BuildBase details with BuildBase, then
 * saves the secrets to the vault and the public ids to the setup state
 * (AC-F009-2). The first save finishes setup and opens the other routes
 * (AC-F009-1). Rerunning it later needs an instance admin (AC-F009-4).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { setupAccess } from "./access.ts";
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
      401: errorResponse("The setup token is wrong, or nobody is signed in."),
      403: errorResponse(
        "The setup token stopped working, or the caller is not an instance admin.",
      ),
      409: errorResponse("Setup changed at the same time; load it again and retry."),
      422: errorResponse("BuildBase refused the details; `details.fields` names which."),
      503: errorResponse("SETUP_TOKEN or MASTER_KEY is not usable, or BuildBase did not answer."),
    },
  }),
  handler: async (c) => {
    const body = c.req.valid("json");
    const { setup, actor } = await setupAccess(c, body.token);
    const returnUrl = new URL("/", c.req.url).toString();
    const stored = await setup.saveBuildBase(body.buildbase, actor, returnUrl);
    return c.json({ setup: await setup.status(stored), via: actor.via }, 200);
  },
});
