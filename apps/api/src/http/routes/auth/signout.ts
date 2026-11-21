/**
 * `POST /v1/auth/signout`: ends the session at BuildBase, forgets it here and
 * clears the cookie. Signing out without a session is not an error.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { clearSessionCookie, readSessionCookie } from "./cookie.ts";
import { facadeFor, forgetCurrentSession } from "./current.ts";
import { signOutAnswerSchema } from "./schemas.ts";

export const signOutRoute = defineRoute({
  // Anyone may sign out; without a session there is nothing to end.
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/signout",
    operationId: "signOut",
    tags: ["auth"],
    summary: "Sign out",
    responses: {
      200: {
        description: "Signed out: the session ended and the cookie is cleared.",
        content: { "application/json": { schema: signOutAnswerSchema } },
      },
      503: errorResponse("BuildBase did not answer; the cookie is cleared, so try again."),
    },
  }),
  handler: async (c) => {
    const sessionId = readSessionCookie(c);
    clearSessionCookie(c);
    forgetCurrentSession(c);
    if (sessionId !== undefined) await (await facadeFor(c).sessions()).end(sessionId);
    return c.json({ signedOut: true as const }, 200);
  },
});
