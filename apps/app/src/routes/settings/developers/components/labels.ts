/** How deliveries and dates read on Settings: developers. */
import { formatMoment } from "../../../../lib/format.ts";
import type { MessageKey } from "../../../../messages/index.ts";
import type { WebhookDelivery } from "../queries.ts";
import events from "./events.json";

type Tone = "positive" | "caution" | "waiting" | "critical";

export const DELIVERY_STATUS: Readonly<
  Record<WebhookDelivery["status"], { label: MessageKey; tone: Tone }>
> = {
  pending: { label: "developers.delivery.pending", tone: "waiting" },
  retrying: { label: "developers.delivery.retrying", tone: "caution" },
  delivered: { label: "developers.delivery.delivered", tone: "positive" },
  failed: { label: "developers.delivery.failed", tone: "critical" },
};

export const when = formatMoment;

/** What each webhook event means, said plainly beside its id (CR-123, UI-22); in this chunk, not en.json. */
const EVENTS: Readonly<Record<string, string>> = events;

/** The event's plain description, or none for an event this app does not know yet. */
export function eventDescription(type: string): string | undefined {
  return EVENTS[type];
}
