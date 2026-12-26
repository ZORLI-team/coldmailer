/** The booking operations for one request, who is changing what, and this API's own address. */
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { bookingContextFor, type BookingContext } from "../context.ts";

export function bookingsOf(c: Context<AppEnv>): BookingContext {
  return bookingContextFor(c.env, c.get("logger"));
}

export { changeOf } from "../../../http/routes/events/caller.ts";
export { apiBaseOf } from "../../../http/api-base.ts";
