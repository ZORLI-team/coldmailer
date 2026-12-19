/**
 * CORS (AC-F007-4): only the app origins, which the runtime config has
 * already checked are on the API's registrable domain, may call the API, and
 * they may send credentials (the session cookie, D-012). They are the
 * APP_ORIGINS override, else the origins saved in setup, else (D-024) any
 * https origin on the API's own registrable domain (`config/app-origins.ts`).
 * Any other origin gets no CORS headers at all, so the browser blocks it; a
 * preflight from it is answered with no permissions. Without a valid policy
 * no origin is allowed; before first-run setup it is valid while BuildBase's
 * ids are not.
 */
import { CORS_PREFLIGHT_CACHE_SECONDS } from "@ce/core/constants";
import { cors } from "hono/cors";
import { allowsOrigin } from "../../config/index.ts";
import type { Context, MiddlewareHandler } from "hono";
import { WORKSPACE_HEADER } from "../../platform/buildbase/workspaces.ts";
import type { AppEnv } from "../types.ts";
import { CORRELATION_HEADER } from "./correlation.ts";
import { IDEMPOTENCY_HEADER, REPLAYED_HEADER } from "./idempotency.ts";

// The app names the workspace it acts in with X-Workspace-Id (T-014, CR-026), and
// may name a create with Idempotency-Key so a retry is not made twice (CR-123).
export const CORS_ALLOWED_HEADERS = Object.freeze([
  "Content-Type",
  CORRELATION_HEADER,
  WORKSPACE_HEADER,
  IDEMPOTENCY_HEADER,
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
  if (origin === undefined || result === undefined) return null;
  // Before setup only BuildBase's ids are missing: the setup page may still call (CR-032).
  const policy = result.ok ? result.config.appOriginPolicy : result.appOriginPolicy;
  return policy !== undefined && allowsOrigin(policy, origin) ? origin : null;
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
        exposeHeaders: [CORRELATION_HEADER, REPLAYED_HEADER],
        // The app sends its workspace header on nearly every call, so without this each call
        // would wait for a preflight first. An allowed origin always gets the same answer.
        maxAge: CORS_PREFLIGHT_CACHE_SECONDS,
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
