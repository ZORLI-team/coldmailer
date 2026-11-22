/**
 * The BuildBase facade and the signed-in session for one request. Both are
 * worked out once per request, however many guards and handlers ask, and a
 * session BuildBase no longer knows clears the cookie (AC-F011-2).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import {
  buildBaseOf,
  type BuildBaseFacade,
  type Session,
} from "../../../platform/buildbase/index.ts";
import type { AppEnv } from "../../types.ts";
import { clearSessionCookie, readSessionCookie } from "./cookie.ts";

const facades = new WeakMap<Request, BuildBaseFacade>();
const sessions = new WeakMap<Request, Promise<Session>>();

export function facadeFor(c: Context<AppEnv>): BuildBaseFacade {
  const known = facades.get(c.req.raw);
  if (known !== undefined) return known;
  const facade = buildBaseOf(c.env, c.get("logger"));
  facades.set(c.req.raw, facade);
  return facade;
}

function isSignedOut(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.signedOut.code;
}

async function validate(c: Context<AppEnv>): Promise<Session> {
  const sessionId = readSessionCookie(c);
  if (sessionId === undefined) throw new AppError(CORE_ERRORS.signedOut);
  try {
    return await (await facadeFor(c).sessions()).validate(sessionId);
  } catch (error) {
    if (isSignedOut(error)) clearSessionCookie(c);
    throw error;
  }
}

/** The request's session; `auth.signed_out` (401) without a live one. */
export function currentSession(c: Context<AppEnv>): Promise<Session> {
  const known = sessions.get(c.req.raw);
  if (known !== undefined) return known;
  const session = validate(c);
  sessions.set(c.req.raw, session);
  return session;
}

/** Forgets the request's session, after sign-out. */
export function forgetCurrentSession(c: Context<AppEnv>): void {
  sessions.delete(c.req.raw);
}
