/**
 * Link and open tracking events (F-046, built by T-058), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Topic:
 * `tracking`. Payloads carry the message id, the link's position and the
 * request's method, never a URL, an address or a user agent (those stay in
 * the `tracking_events` row, whose id is the event's). Subject:
 * `message:<id>`. Machine-versus-person labels come later (F-047).
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const method = z.enum(["GET", "HEAD"]);

export const TRACKING_EVENTS = Object.freeze({
  /** The open image of a sent message was fetched. */
  trackingOpenRecorded: defineEvent(
    "tracking.open_recorded",
    1,
    z.strictObject({ messageId: idSchema("msg"), method }),
    { topic: "tracking" },
  ),
  /** A rewritten link of a sent message was followed (or asked for with HEAD). */
  trackingClickRecorded: defineEvent(
    "tracking.click_recorded",
    1,
    z.strictObject({
      messageId: idSchema("msg"),
      position: z.number().int().positive(),
      method,
    }),
    { topic: "tracking" },
  ),
});
