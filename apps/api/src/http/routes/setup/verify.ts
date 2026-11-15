/**
 * `POST /v1/setup/verify`: checks the setup code from the Worker's logs, or
 * the SETUP_TOKEN override (D-024), or that the caller is an instance admin,
 * and answers where setup stands, including whether MASTER_KEY can open the
 * vault, so the setup page can say what to fix. A right code leaves the
 * setup claim cookie for the first sign-in (`claim-cookie.ts`).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { setupAccess, statusOf } from "./access.ts";
import { setupAnswerSchema, verifyBodySchema } from "./schemas.ts";

export const verifySetupRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/verify",
    operationId: "verifySetup",
    tags: ["setup"],
    summary: "Check the setup code and read where setup stands",
    request: {
      body: { required: true, content: { "application/json": { schema: verifyBodySchema } } },
    },
    responses: {
      200: {
        description: "The token (or the instance admin) is accepted; where setup stands.",
        content: { "application/json": { schema: setupAnswerSchema } },
      },
      400: errorResponse("The body is not valid."),
      401: errorResponse("The setup code is wrong, or nobody is signed in."),
      403: errorResponse("The setup code stopped working, or the caller is not an instance admin."),
      503: errorResponse("No setup code has been issued yet."),
    },
  }),
  handler: async (c) => {
    const access = await setupAccess(c, c.req.valid("json").token);
    return c.json({ setup: await statusOf(c, access), via: access.actor.via }, 200);
  },
});
