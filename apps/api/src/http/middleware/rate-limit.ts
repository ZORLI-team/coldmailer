/**
 * REST API rate limits (CR-144, audit finding S3). Two Cloudflare rate
 * limiting bindings, as the MCP endpoint has its own (`MCP_RATE_LIMITER`):
 *
 * - `PUBLIC_RATE_LIMITER`, keyed by the caller's IP address, on the public
 *   routes that check a code or a session, or read the vault (setup, sign-in,
 *   health): PUBLIC_RATE_LIMIT_REQUESTS per PUBLIC_RATE_LIMIT_PERIOD_SECONDS.
 * - `API_RATE_LIMITER` on every other API route, keyed by who calls: the API
 *   key's id, else a hash of the session cookie, else the IP address:
 *   API_RATE_LIMIT_REQUESTS per API_RATE_LIMIT_PERIOD_SECONDS.
 *
 * Over a limit the answer is 429 `http.rate_limited` with `Retry-After`.
 * Outside services' webhooks, unsubscribe pages, live updates and MCP (which
 * has its own limit) are not counted here, nor are CORS preflights, nor a
 * request with no caller to count by (no `CF-Connecting-IP`, which Cloudflare
 * always sets). Without
 * a binding (an instance deployed before CR-144) requests pass, so an upgrade
 * never locks people out; the self-host setup script copies the bindings.
 */
import {
  API_RATE_LIMIT_PERIOD_SECONDS,
  PUBLIC_RATE_LIMIT_PERIOD_SECONDS,
} from "@ce/core/constants";
import { AppError, defineErrorCode } from "@ce/core/errors";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { SESSION_COOKIE } from "../routes/auth/cookie.ts";
import { handleError } from "./error-handler.ts";
import type { AppEnv } from "../types.ts";

export const API_RATE_LIMIT_BINDING = "API_RATE_LIMITER";
export const PUBLIC_RATE_LIMIT_BINDING = "PUBLIC_RATE_LIMITER";

export const RATE_LIMIT_ERRORS = Object.freeze({
  rateLimited: defineErrorCode("http.rate_limited", {
    kind: "retryable",
    status: 429,
    description:
      "Too many requests in a short time. Wait for the time Retry-After gives, then try again.",
  }),
});

/** Public routes counted per IP address: they check a code or a session, or read the vault. */
const PUBLIC_COUNTED = [/^\/health$/, /^\/v1\/setup(\/|$)/, /^\/v1\/auth\/verify$/];
/** Never counted here: outside services, prospects' pages, live sockets and MCP's own limit. */
const NOT_COUNTED = [
  /^\/v1\/webhooks\//,
  /^\/u(\/|$)/,
  /^\/v1\/live$/,
  /^\/mcp(\/|$)/,
  /^\/\.well-known\//,
  /^\/v1\/mcp\//,
  /^\/v1\/mailboxes\/oauth\/callback$/,
  /^\/config\.json$/,
  /^\/openapi\.json$/,
];

const API_KEY_PREFIX = "cmk.";
const KEY_ID_PART = 2;

function isRateLimit(value: unknown): value is RateLimit {
  return (
    typeof value === "object" &&
    value !== null &&
    "limit" in value &&
    typeof value.limit === "function"
  );
}

function limiterOf(env: object, binding: string): RateLimit | null {
  const value: unknown = (env as Record<string, unknown>)[binding];
  return isRateLimit(value) ? value : null;
}

/** The caller's IP address, which Cloudflare always sets; null outside Cloudflare (local tests). */
function ipOf(c: Context<AppEnv>): string | null {
  return c.req.header("CF-Connecting-IP") ?? null;
}

async function hashOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Who is counted: the API key's id, the session, or the IP address. Nothing secret is kept. */
export async function callerKeyOf(c: Context<AppEnv>): Promise<string | null> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(c.req.header("Authorization") ?? "")?.[1];
  if (bearer !== undefined) {
    const keyId = bearer.startsWith(API_KEY_PREFIX) ? bearer.split(".")[KEY_ID_PART] : undefined;
    return keyId === undefined || keyId === "" ? `bearer:${await hashOf(bearer)}` : `key:${keyId}`;
  }
  const session = getCookie(c, SESSION_COOKIE);
  if (session !== undefined && session !== "") return `session:${await hashOf(session)}`;
  const ip = ipOf(c);
  return ip === null ? null : `ip:${ip}`;
}

export function rateLimitMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const path = c.req.path;
    if (c.req.method === "OPTIONS" || NOT_COUNTED.some((pattern) => pattern.test(path)))
      return next();
    const isPublic = PUBLIC_COUNTED.some((pattern) => pattern.test(path));
    const limiter = limiterOf(c.env, isPublic ? PUBLIC_RATE_LIMIT_BINDING : API_RATE_LIMIT_BINDING);
    if (limiter === null) return next();
    const ip = ipOf(c);
    const key = isPublic ? (ip === null ? null : `ip:${ip}`) : await callerKeyOf(c);
    // No IP address means no Cloudflare in front (the local test pool): nothing to count by.
    if (key === null) return next();
    const { success } = await limiter.limit({ key });
    if (success) return next();
    const retryAfter = isPublic ? PUBLIC_RATE_LIMIT_PERIOD_SECONDS : API_RATE_LIMIT_PERIOD_SECONDS;
    const response = await handleError(
      new AppError(RATE_LIMIT_ERRORS.rateLimited, { details: { retryAfterSeconds: retryAfter } }),
      c,
    );
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  };
}
