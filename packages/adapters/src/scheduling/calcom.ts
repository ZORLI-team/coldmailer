/**
 * Cal.com (cal.com or self-hosted). The person adds the webhook in Cal.com
 * themselves, with our address and secret, so Cal.com is never called.
 * `X-Cal-Signature-256` is the hex HMAC-SHA256 of the raw body under that
 * secret. It carries no time of its own; a replayed delivery changes
 * nothing, because each booking's `uid` is recorded once and a cancelled
 * one is never booked again. Body: `{ triggerEvent, createdAt, payload }`.
 */
import { z } from "zod";
import { unreadable } from "./errors.ts";
import { addressesOf, jsonOf, timeOf } from "./read.ts";
import { hmacMatches } from "./signature.ts";
import type { SchedulingAdapter } from "./types.ts";

const SIGNATURE_HEADER = "x-cal-signature-256";
/** What Cal.com sends in the signature's place when the webhook has no secret. */
const NO_SECRET = "no-secret-provided";

const envelopeSchema = z.object({ triggerEvent: z.string(), payload: z.unknown() });
const uid = z.string().min(1);
const cancelledSchema = z.object({ uid });
const bookedSchema = z.object({
  uid,
  rescheduleUid: z.string().nullish(),
  startTime: z.string().nullish(),
  attendees: z.array(z.object({ email: z.string().nullish() })),
});

function parsed<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  return result.success ? result.data : unreadable("calcom");
}

export const calcom: SchedulingAdapter = Object.freeze({
  id: "calcom",
  name: "Cal.com",
  async verify({ body, headers, secret }) {
    const signature = headers.get(SIGNATURE_HEADER);
    if (signature === null || signature === "" || signature === NO_SECRET) return "unsigned";
    return (await hmacMatches(secret, body, signature)) ? "valid" : "invalid";
  },
  read(body) {
    const { triggerEvent, payload } = parsed(envelopeSchema, jsonOf(body, "calcom"));
    switch (triggerEvent) {
      case "BOOKING_CREATED":
      case "BOOKING_RESCHEDULED": {
        const booking = parsed(bookedSchema, payload);
        return {
          kind: "booked",
          externalId: booking.uid,
          replaces: booking.rescheduleUid ?? null,
          startsAt: timeOf(booking.startTime),
          attendees: addressesOf(booking.attendees.map((each) => each.email)),
        };
      }
      case "BOOKING_CANCELLED":
      case "BOOKING_REJECTED":
        return { kind: "cancelled", externalId: parsed(cancelledSchema, payload).uid };
      default:
        return { kind: "ignored" };
    }
  },
} satisfies SchedulingAdapter);
