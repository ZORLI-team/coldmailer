/**
 * `POST /v1/auth/verify` (AC-F011-1): swaps the code from BuildBase's hosted
 * sign-in page for a BuildBase session, with the client secret first-run
 * setup saved in the vault, and sets the HttpOnly, Secure, SameSite=Lax
 * session cookie. The first person to sign in after setup with the setup
 * claim cookie (left when this browser entered the setup code, D-024)
 * becomes instance admin, which retires the code (AC-F009-3), and pins the
 * browser's origin as the app's only origin when none was saved (CR-139).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { clearSetupClaim, readSetupClaim } from "../setup/index.ts";
import { setSessionCookie } from "./cookie.ts";
import { facadeFor } from "./current.ts";
import { sessionAnswerSchema, verifyBodySchema } from "./schemas.ts";
import { sessionAnswer } from "./session.ts";

export const verifySignInRoute = defineRoute({
  // Signing in is how a person gets a session, so it cannot need one.
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/verify",
    operationId: "verifySignIn",
    tags: ["auth"],
    summary: "Finish a hosted sign-in",
    request: {
      body: { required: true, content: { "application/json": { schema: verifyBodySchema } } },
    },
    responses: {
      200: {
        description: "Signed in: the session cookie is set.",
        content: { "application/json": { schema: sessionAnswerSchema } },
      },
      400: errorResponse("The body is not valid."),
      401: errorResponse("BuildBase refused the code (used, unknown or expired)."),
      503: errorResponse(
        "BuildBase did not answer, MASTER_KEY cannot open the vault, or BuildBase refused this instance's saved client secret or id (`buildbase.client_secret_refused`: an admin must replace it; see /setup?recover=1).",
      ),
    },
  }),
  handler: async (c) => {
    const { code } = c.req.valid("json");
    const facade = facadeFor(c);
    const sessions = await facade.sessions();
    const session = await sessions.start(code, await facade.clientSecret());
    const claim = readSetupClaim(c);
    const instanceAdmin = await facade.setup.claimFirstAdmin(
      session.user.id,
      c.get("correlationId"),
      claim,
      c.req.header("Origin"),
    );
    if (instanceAdmin && claim !== undefined) clearSetupClaim(c);
    setSessionCookie(c, session.sessionId);
    c.get("logger").info("signed in", { instanceAdmin });
    return c.json(sessionAnswer(session, instanceAdmin), 200);
  },
});
