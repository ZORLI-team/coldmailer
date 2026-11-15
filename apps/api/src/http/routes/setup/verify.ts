/**
 * `POST /v1/setup/verify`: checks SETUP_TOKEN (or that the caller is an
 * instance admin) and answers where setup stands, including whether
 * MASTER_KEY can open the vault, so the setup page can say what to fix.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { setupAccess } from "./access.ts";
import { setupAnswerSchema, verifyBodySchema } from "./schemas.ts";

export const verifySetupRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/verify",
    operationId: "verifySetup",
    tags: ["setup"],
    summary: "Check the setup token and read where setup stands",
    request: {
      body: { required: true, content: { "application/json": { schema: verifyBodySchema } } },
    },
    responses: {
      200: {
        description: "The token (or the instance admin) is accepted; where setup stands.",
        content: { "application/json": { schema: setupAnswerSchema } },
      },
      400: errorResponse("The body is not valid."),
      401: errorResponse("The setup token is wrong, or nobody is signed in."),
      403: errorResponse(
        "The setup token stopped working, or the caller is not an instance admin.",
      ),
      503: errorResponse("SETUP_TOKEN is not set on this Worker."),
    },
  }),
  handler: async (c) => {
    const { setup, actor, stored } = await setupAccess(c, c.req.valid("json").token);
    return c.json({ setup: await setup.status(stored), via: actor.via }, 200);
  },
});
