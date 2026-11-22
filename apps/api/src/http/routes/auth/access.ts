/**
 * `GET /v1/auth/access`: what the signed-in person may do in the workspace
 * the request names (`X-Workspace-Id`), as BuildBase resolves it: their role,
 * whether they own the workspace, and our permission keys they hold. The app
 * uses it to show each person the steps they can take (CR-123, UI-4); the
 * API still checks every route itself.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { accessHere } from "./guards.ts";

const accessSchema = z
  .object({
    access: z.object({
      role: z.string().nullable().openapi({ description: "The role, or null when not a member." }),
      isOwner: z.boolean().openapi({ description: "The workspace's owner holds every key." }),
      permissions: z
        .array(z.string())
        .openapi({ description: "Our permission keys held, sorted." }),
    }),
  })
  .openapi("MemberAccess");

export const readAccessRoute = defineRoute({
  // Anyone signed in may ask about themselves; the answer is 401 without a session.
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/access",
    operationId: "readAccess",
    tags: ["auth"],
    summary: "Read what you may do in this workspace",
    responses: {
      200: {
        description: "Your role and permission keys in the workspace.",
        content: { "application/json": { schema: accessSchema } },
      },
      400: errorResponse("No workspace named, or not in BuildBase's id format."),
      401: errorResponse("Nobody is signed in, or BuildBase ended the session."),
      503: errorResponse("BuildBase did not answer."),
    },
  }),
  handler: async (c) => {
    const { role, isOwner, permissions } = await accessHere(c);
    return c.json({ access: { role, isOwner, permissions } }, 200);
  },
});
