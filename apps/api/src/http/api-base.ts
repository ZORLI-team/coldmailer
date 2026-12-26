/** This API's own address (CR-228): the runtime config's, else the request's origin. */
import type { Context } from "hono";
import type { AppEnv } from "./types.ts";

export function apiBaseOf(c: Context<AppEnv>): string {
  const config = c.get("runtimeConfig");
  return config.ok ? config.config.apiBaseUrl : new URL(c.req.url).origin;
}
