/**
 * Builds the API's Hono app: correlation ids, runtime config, CORS, the
 * registered routes, `/openapi.json`, and JSON errors for everything else.
 */
import type { LogSink } from "@ce/core/logger";
import type { RuntimeConfigSource } from "../config/index.ts";
import { correlationMiddleware } from "./middleware/correlation.ts";
import { bodyLimitMiddleware } from "./middleware/body-limit.ts";
import { corsMiddleware } from "./middleware/cors.ts";
import { handleError, handleNotFound } from "./middleware/error-handler.ts";
import { rateLimitMiddleware } from "./middleware/rate-limit.ts";
import { runtimeConfigMiddleware } from "./middleware/runtime-config.ts";
import { buildOpenApiDocument } from "./openapi/document.ts";
import { newApi, register } from "./registry.ts";
import { registerRoutes, runtimeConfigSource } from "./routes/index.ts";
import { openApiRoute } from "./routes/platform/openapi.ts";
import type { Api } from "./types.ts";

export interface CreateAppOptions {
  configSource?: RuntimeConfigSource;
  /** Where request log lines go; the default is the console (Workers Logs). */
  logSink?: LogSink;
  /** Extra routes, for tests of the registry; production routes go in `routes/index.ts`. */
  extend?: (api: Api) => void;
}

export function createApp(options: CreateAppOptions = {}): Api {
  const api = newApi();
  api.use(correlationMiddleware(options.logSink ? { sink: options.logSink } : {}));
  api.use(runtimeConfigMiddleware(options.configSource ?? runtimeConfigSource));
  api.use(corsMiddleware());
  // CR-144: REST API rate limits, after CORS so a 429 still reaches the app.
  api.use(rateLimitMiddleware());
  api.use(bodyLimitMiddleware());
  api.onError(handleError);
  api.notFound(handleNotFound);

  registerRoutes(api);
  options.extend?.(api);
  register(api, "/", [openApiRoute(() => buildOpenApiDocument(api))]);
  return api;
}
