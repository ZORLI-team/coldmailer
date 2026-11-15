/**
 * CORS (AC-F007-4): only the configured app origins, which the runtime config
 * has already checked are on the API's registrable domain, may call the API,
 * and they may send credentials (the session cookie, D-012). Any other origin
 * gets no CORS headers at all, so the browser blocks it; a preflight from it
 * is answered with no permissions. Without a valid config no origin is allowed.
 */
import { cors } from "hono/cors";
import type { Context, MiddlewareHandler } from "hono";
import { WORKSPACE_HEADER } from "../../platform/buildbase/workspaces.ts";
import type { AppEnv } from "../types.ts";
import { CORRELATION_HEADER } from "./correlation.ts";

// The app names the workspace it acts in with X-Workspace-Id (T-014, CR-026).
export const CORS_ALLOWED_HEADERS = Object.freeze([
  "Content-Type",
  CORRELATION_HEADER,
  WORKSPACE_HEADER,
]);
export const CORS_ALLOWED_METHODS = Object.freeze([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

const NO_CONTENT = 204;

function allowedOrigin(c: Context<AppEnv>): string | null {
  const origin = c.req.header("Origin");
  const result = c.get("runtimeConfig") as AppEnv["Variables"]["runtimeConfig"] | undefined;
  if (origin === undefined || result === undefined || !result.ok) return null;
  return result.config.appOrigins.includes(origin) ? origin : null;
}

export function corsMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const origin = allowedOrigin(c);
    if (origin !== null) {
      const allow = cors({
        origin,
        credentials: true,
        allowMethods: [...CORS_ALLOWED_METHODS],
        allowHeaders: [...CORS_ALLOWED_HEADERS],
        exposeHeaders: [CORRELATION_HEADER],
      });
      return allow(c, next);
    }
    if (c.req.method === "OPTIONS" && c.req.header("Origin") !== undefined)
      return c.body(null, NO_CONTENT, { Vary: "Origin" });
    await next();
    c.header("Vary", "Origin", { append: true });
    return undefined;
  };
}
