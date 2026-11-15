/** The JSON error body every route answers with (see `middleware/error-handler.ts`). */
import { z } from "@hono/zod-openapi";

const detailScalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const errorBodySchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: "config.not_configured" }),
      kind: z.enum(["retryable", "permanent", "poison"]),
      message: z.string(),
      details: z.record(z.string(), z.union([detailScalar, z.array(detailScalar)])),
      correlationId: z.string(),
    }),
  })
  .openapi("Error");

export function errorResponse(description: string) {
  return { description, content: { "application/json": { schema: errorBodySchema } } };
}
