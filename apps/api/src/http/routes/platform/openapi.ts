/** `GET /openapi.json`: the generated OpenAPI document of every registered route. */
import { createRoute, z } from "@hono/zod-openapi";
import { defineRoute, PUBLIC, type ApiRoute } from "../../registry.ts";
import { jsonResponse } from "./responses.ts";

const documentSchema = z
  .record(z.string(), z.unknown())
  .openapi("OpenApiDocument", { description: "An OpenAPI 3.1 document." });

/** `getDocument` is called on the first request and its answer kept for the isolate's life. */
export function openApiRoute(getDocument: () => object): ApiRoute {
  let cached: Record<string, unknown> | undefined;
  return defineRoute({
    permission: PUBLIC,
    route: createRoute({
      method: "get",
      path: "/openapi.json",
      operationId: "getOpenApiDocument",
      tags: ["platform"],
      summary: "This API's OpenAPI document",
      responses: {
        200: jsonResponse("The OpenAPI document.", documentSchema),
      },
    }),
    handler: (c) => {
      cached ??= documentSchema.parse(getDocument());
      return c.json(cached, 200);
    },
  });
}
