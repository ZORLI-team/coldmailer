/**
 * Delivery marks: a notification is sent once even when its event is
 * handled again. The handler's processed mark commits only after every
 * recipient was tried, so a failure part way (BuildBase down for the second
 * recipient, Slack busy) retries the whole event; the marks, kept in KV for
 * WEBHOOK_OUT_MAX_HOURS (longer than every retry), remember what already went
 * out and what BuildBase or Slack answered, so the retry sends only the rest
 * and still records each outcome. Keys hold ids only.
 */
import { WEBHOOK_OUT_MAX_HOURS } from "@ce/core/constants";
import { z } from "zod";

const SECONDS_PER_HOUR = 3600;
const PREFIX = "notified:";

export const deliveryOutcomeSchema = z.strictObject({
  sent: z.boolean(),
  email: z.boolean(),
  push: z.boolean(),
  reason: z.string().nullable(),
});
export type DeliveryOutcome = z.infer<typeof deliveryOutcomeSchema>;

export interface DeliveryMarks {
  read(key: string): Promise<DeliveryOutcome | null>;
  write(key: string, outcome: DeliveryOutcome): Promise<void>;
}

export function markKey(parts: {
  handler: string;
  eventId: string;
  channel: string;
  recipient: string;
}): string {
  return `${PREFIX}${parts.handler}:${parts.eventId}:${parts.channel}:${parts.recipient}`;
}

export function kvMarks(kv: KVNamespace): DeliveryMarks {
  return Object.freeze({
    async read(key: string) {
      const stored = await kv.get(key, "json");
      const parsed = deliveryOutcomeSchema.safeParse(stored);
      return parsed.success ? parsed.data : null;
    },
    async write(key: string, outcome: DeliveryOutcome) {
      await kv.put(key, JSON.stringify(outcome), {
        expirationTtl: WEBHOOK_OUT_MAX_HOURS * SECONDS_PER_HOUR,
      });
    },
  } satisfies DeliveryMarks);
}
