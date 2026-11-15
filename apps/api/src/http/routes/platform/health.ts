/** `GET /health`: public liveness check. Later tasks add vault and setup status. */
import { createRoute, z } from "@hono/zod-openapi";
import { defineRoute, PUBLIC } from "../../registry.ts";

export const healthSchema = z
  .object({ status: z.literal("ok") })
  .openapi("Health", { description: "The Worker is up." });

export const healthRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/health",
    operationId: "getHealth",
    tags: ["platform"],
    summary: "Liveness check",
    responses: {
      200: {
        description: "The Worker is up.",
        content: { "application/json": { schema: healthSchema } },
      },
    },
  }),
  handler: (c) => c.json({ status: "ok" as const }, 200),
});
