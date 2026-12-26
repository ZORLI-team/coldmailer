/**
 * Calendly's deliveries. `Calendly-Webhook-Signature` is
 * `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">` under the
 * signing key given when the subscription was made (`calendly-api.ts`).
 * Moving a meeting sends `invitee.canceled` with `rescheduled: true` for
 * the old invitee and `invitee.created` with `old_invitee` for the new one,
 * in either order: the first is ignored and the second carries the move.
 */
import { WEBHOOK_REPLAY_WINDOW_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import { unreadable } from "./errors.ts";
import { addressesOf, jsonOf, timeOf } from "./read.ts";
import { hmacMatches } from "./signature.ts";
import type { SchedulingAdapter } from "./types.ts";

const SIGNATURE_HEADER = "calendly-webhook-signature";
const SIGNATURE = /^t=(\d+),\s*v1=([0-9a-fA-F]+)$/;

const envelopeSchema = z.object({ event: z.string(), payload: z.unknown() });
const inviteeSchema = z.object({
  uri: z.string().min(1),
  email: z.string().nullish(),
  rescheduled: z.boolean().nullish(),
  old_invitee: z.string().nullish(),
  scheduled_event: z.object({ start_time: z.string().nullish() }).nullish(),
});

function parsed<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  return result.success ? result.data : unreadable("calendly");
}

export const calendly: SchedulingAdapter = Object.freeze({
  id: "calendly",
  name: "Calendly",
  async verify({ body, headers, secret, now }) {
    const header = headers.get(SIGNATURE_HEADER);
    if (header === null || header === "") return "unsigned";
    const [, time, signature] = SIGNATURE.exec(header) ?? [];
    if (time === undefined || signature === undefined) return "invalid";
    if (!(await hmacMatches(secret, `${time}.${body}`, signature))) return "invalid";
    const age = Math.abs(now / MS_PER_SECOND - Number(time));
    return age > WEBHOOK_REPLAY_WINDOW_SECONDS ? "expired" : "valid";
  },
  read(body) {
    const { event, payload } = parsed(envelopeSchema, jsonOf(body, "calendly"));
    if (event !== "invitee.created" && event !== "invitee.canceled") return { kind: "ignored" };
    const invitee = parsed(inviteeSchema, payload);
    if (event === "invitee.canceled")
      return invitee.rescheduled === true
        ? { kind: "ignored" }
        : { kind: "cancelled", externalId: invitee.uri };
    return {
      kind: "booked",
      externalId: invitee.uri,
      replaces: invitee.old_invitee ?? null,
      startsAt: timeOf(invitee.scheduled_event?.start_time),
      attendees: addressesOf([invitee.email]),
    };
  },
} satisfies SchedulingAdapter);
