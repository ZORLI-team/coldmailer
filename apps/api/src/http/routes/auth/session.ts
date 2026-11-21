/**
 * `GET /v1/auth/session`: who is signed in, for the app's BuildBase provider
 * and its screens. The session is confirmed with BuildBase at most once per
 * SESSION_CACHE_SECONDS; a session BuildBase ended answers 401 and clears
 * the cookie (AC-F011-2).
 */
import { createRoute } from "@hono/zod-openapi";
import type { Session } from "../../../platform/buildbase/index.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { currentSession, facadeFor } from "./current.ts";
import { sessionAnswerSchema } from "./schemas.ts";

export function sessionAnswer(session: Session, instanceAdmin: boolean) {
  return {
    session: {
      user: session.user,
      sessionId: session.sessionId,
      signedInAt: session.signedInAt,
      instanceAdmin,
    },
  };
}

export const readSessionRoute = defineRoute({
  // Anyone may ask; the answer is 401 without a live session.
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/session",
    operationId: "readSession",
    tags: ["auth"],
    summary: "Read the signed-in session",
    responses: {
      200: {
        description: "The signed-in person and their session.",
        content: { "application/json": { schema: sessionAnswerSchema } },
      },
      401: errorResponse("Nobody is signed in, or BuildBase ended the session."),
      503: errorResponse("BuildBase did not answer."),
    },
  }),
  handler: async (c) => {
    const session = await currentSession(c);
    const { state } = await facadeFor(c).setup.store.read();
    const instanceAdmin = state.instanceAdmins.includes(session.user.id);
    return c.json(sessionAnswer(session, instanceAdmin), 200);
  },
});
