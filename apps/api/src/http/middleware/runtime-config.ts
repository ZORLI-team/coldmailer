/**
 * Reads the runtime config once per request and keeps it on the context. The
 * request's URL goes with it: its origin is the API's base URL (D-024).
 */
import type { MiddlewareHandler } from "hono";
import type { RuntimeConfigSource } from "../../config/index.ts";
import type { AppEnv } from "../types.ts";

export function runtimeConfigMiddleware(source: RuntimeConfigSource): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set("runtimeConfig", await source(c.env, { requestUrl: c.req.url }));
    await next();
  };
}
