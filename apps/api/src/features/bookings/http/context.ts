/** The booking operations for one request, who is changing what, and this API's own address. */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import { bookingContextFor, type BookingContext, type Change } from "../context.ts";

export function bookingsOf(c: Context<AppEnv>): BookingContext {
  return bookingContextFor(c.env, c.get("logger"));
}

/** This API's address, which the scheduling tool posts to: the runtime config's, else the request's. */
export function apiBaseOf(c: Context<AppEnv>): string {
  const config = c.get("runtimeConfig");
  return config.ok ? config.config.apiBaseUrl : new URL(c.req.url).origin;
}

/** The member (or API key) acting, in the workspace the request names. */
export async function changeOf(c: Context<AppEnv>): Promise<Change> {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, workspaceId, correlationId: c.get("correlationId") };
}
