/** How deliveries and dates read on Settings: developers. */
import type { MessageKey } from "../../../../messages/index.ts";
import type { WebhookDelivery } from "../queries.ts";

type Tone = "positive" | "caution" | "waiting" | "critical";

export const DELIVERY_STATUS: Readonly<
  Record<WebhookDelivery["status"], { label: MessageKey; tone: Tone }>
> = {
  pending: { label: "developers.delivery.pending", tone: "waiting" },
  retrying: { label: "developers.delivery.retrying", tone: "caution" },
  delivered: { label: "developers.delivery.delivered", tone: "positive" },
  failed: { label: "developers.delivery.failed", tone: "critical" },
};

export const when = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** What each webhook event means, said plainly beside its id (CR-123, UI-22). */
const EVENT_LABEL: Readonly<Record<string, MessageKey>> = {
  "triage.completed": "developers.event.triage.completed",
  "message.sent": "developers.event.message.sent",
  "bounce.detected": "developers.event.bounce.detected",
  "unsubscribe.received": "developers.event.unsubscribe.received",
  "contact.suppressed": "developers.event.contact.suppressed",
  "draft.created": "developers.event.draft.created",
  "draft.approved": "developers.event.draft.approved",
  "enrollment.started": "developers.event.enrollment.started",
  "enrollment.completed": "developers.event.enrollment.completed",
  "enrollment.stopped": "developers.event.enrollment.stopped",
  "campaign.launched": "developers.event.campaign.launched",
  "campaign.paused": "developers.event.campaign.paused",
  "campaign.archived": "developers.event.campaign.archived",
  "research.completed": "developers.event.research.completed",
  "mailbox.paused": "developers.event.mailbox.paused",
  "tracking.classified": "developers.event.tracking.classified",
};

/** The event's plain description, or none for an event this app does not know yet. */
export function eventDescription(type: string): MessageKey | undefined {
  return EVENT_LABEL[type];
}
