/**
 * The session cookie (AC-F011-1, decision D-012): BuildBase's session id in
 * an HttpOnly, Secure, SameSite=Lax cookie set by the API, which shares a
 * registrable domain with the app. The `__Host-` prefix pins it to the API's
 * host and path `/`, so no other subdomain can set or read it.
 */
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../../types.ts";

export const SESSION_COOKIE = "__Host-ce_session";

const options = { httpOnly: true, secure: true, sameSite: "Lax", path: "/" } as const;

export function readSessionCookie(c: Context<AppEnv>): string | undefined {
  const value = getCookie(c, SESSION_COOKIE);
  return value === undefined || value === "" ? undefined : value;
}

export function setSessionCookie(c: Context<AppEnv>, sessionId: string): void {
  setCookie(c, SESSION_COOKIE, sessionId, options);
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE, options);
}
