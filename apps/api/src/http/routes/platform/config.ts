/**
 * `GET /config.json` (AC-F007-3): what the app reads at start-up so one build
 * works for every deployment: the API base URL and BuildBase's public details
 * (its API URL, org id and client id).
 * The answer is a strict schema of public values; secrets cannot appear.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { HTTP_ERRORS } from "../../errors.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "./error-schema.ts";

export const publicConfigSchema = z
  .strictObject({
    apiBaseUrl: z.url().openapi({ example: "https://coldmailer-api.zorli.workers.dev" }),
    buildbase: z.strictObject({
      serverUrl: z.url().openapi({
        description: "BuildBase's API, which the app's BuildBase provider calls (public).",
        example: "https://api.console.buildbase.app",
      }),
      orgId: z.string().openapi({ description: "BuildBase organisation id (public)." }),
      clientId: z.string().openapi({ description: "BuildBase auth client id (public)." }),
    }),
  })
  .openapi("PublicConfig", { description: "Runtime config for the app. Never holds secrets." });

export type PublicConfig = z.infer<typeof publicConfigSchema>;

export const configRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/config.json",
    operationId: "getConfig",
    tags: ["platform"],
    summary: "Runtime config for the app",
    responses: {
      200: {
        description: "The deployment's public config.",
        content: { "application/json": { schema: publicConfigSchema } },
      },
      503: errorResponse(
        "The deployment is not configured; `details.missing` names what is missing.",
      ),
    },
  }),
  handler: (c) => {
    const result = c.get("runtimeConfig");
    if (!result.ok)
      throw new AppError(HTTP_ERRORS.notConfigured, { details: { missing: [...result.missing] } });
    const body: PublicConfig = publicConfigSchema.parse({
      apiBaseUrl: result.config.apiBaseUrl,
      buildbase: result.config.buildbase,
    });
    c.header("Cache-Control", "no-cache");
    return c.json(body, 200);
  },
});
