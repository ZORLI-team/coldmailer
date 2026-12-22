/**
 * `GET /config.json` (AC-F007-3): what the app reads at start-up so one build
 * works for every deployment: the API base URL and BuildBase's public details
 * (its API URL, org id and client id).
 * The answer is a strict schema of public values; secrets cannot appear.
 * Before first-run setup saved BuildBase's details, it answers 503
 * `setup.required` naming the app's setup page (CR-117), not the variables
 * setup replaced; any other gap is `config.not_configured` naming what.
 */
import { createRoute, z } from "@hono/zod-openapi";
import { siblingOrigin } from "@ce/core/deployment";
import { AppError } from "@ce/core/errors";
import { SETUP_ERRORS } from "../../../platform/setup/index.ts";
import type { RuntimeConfigResult } from "../../../config/index.ts";
import { HTTP_ERRORS } from "../../errors.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { errorResponse } from "./error-schema.ts";

export const publicConfigSchema = z
  .strictObject({
    apiBaseUrl: z.url().openapi({ example: "https://zorli-api.zorli.workers.dev" }),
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

/** The variables first-run setup replaces: missing only these means setup is not finished. */
const SET_BY_SETUP: ReadonlySet<string> = new Set(["BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"]);
const SETUP_PATH = "/setup";

function notReady(
  result: Extract<RuntimeConfigResult, { ok: false }>,
  requestUrl: string,
): AppError {
  const { missing } = result;
  if (missing.length === 0 || !missing.every((name) => SET_BY_SETUP.has(name)))
    return new AppError(HTTP_ERRORS.notConfigured, { details: { missing: [...missing] } });
  const app = result.appOrigins?.[0] ?? siblingOrigin(requestUrl, "api");
  if (app === null) return new AppError(SETUP_ERRORS.required);
  const setupUrl = `${app}${SETUP_PATH}`;
  return new AppError(SETUP_ERRORS.required, {
    message: `Setup is not finished. Open ${setupUrl} to finish it: enter the setup code from the API Worker's logs and connect BuildBase.`,
    details: { setupUrl },
  });
}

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
        "First-run setup is not finished (`setup.required`; `details.setupUrl` is the app's setup page), or the deployment is not configured (`config.not_configured`; `details.missing` names what is missing).",
      ),
    },
  }),
  handler: (c) => {
    const result = c.get("runtimeConfig");
    if (!result.ok) throw notReady(result, c.req.url);
    const body: PublicConfig = publicConfigSchema.parse({
      apiBaseUrl: result.config.apiBaseUrl,
      buildbase: result.config.buildbase,
    });
    c.header("Cache-Control", "no-cache");
    return c.json(body, 200);
  },
});
