/**
 * The setup claim cookie (decision D-024). When a browser proves it holds the
 * setup code (or SETUP_TOKEN), the API keeps that proof in an HttpOnly,
 * Secure, SameSite=Lax cookie on its own host for SETUP_CLAIM_COOKIE_SECONDS.
 * The sign-in that follows sends it back, and only then does the person
 * signing in become the first instance admin. So on a fresh public deployment
 * nobody becomes its admin by signing in first: they would need the code,
 * which only the Worker's logs show. The `__Host-` prefix pins the cookie to
 * the API's host; scripts on the app never see it.
 */
import { SETUP_CLAIM_COOKIE_SECONDS } from "@ce/core/constants";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../../types.ts";

export const SETUP_CLAIM_COOKIE = "__Host-ce_setup";

const options = { httpOnly: true, secure: true, sameSite: "Lax", path: "/" } as const;

export function readSetupClaim(c: Context<AppEnv>): string | undefined {
  const value = getCookie(c, SETUP_CLAIM_COOKIE);
  return value === undefined || value === "" ? undefined : value;
}

export function setSetupClaim(c: Context<AppEnv>, proof: string): void {
  setCookie(c, SETUP_CLAIM_COOKIE, proof, { ...options, maxAge: SETUP_CLAIM_COOKIE_SECONDS });
}

export function clearSetupClaim(c: Context<AppEnv>): void {
  deleteCookie(c, SETUP_CLAIM_COOKIE, options);
}
