/**
 * The events a webhook endpoint may take (F-048): what happens to replies,
 * sends, enrolments, campaigns, booked meetings and mailboxes, each delivered with the ids
 * its event carries. `tracking.classified` is delivered only for the label
 * A person (AC-F047-2, CR-088): machine and likely opens never reach an
 * endpoint. `webhook.test` is the test delivery a person sends from
 * Settings: developers.
 */
import type { EventEnvelope } from "@ce/core/events";
import { triggersAutomations, type TrackingLabel } from "@ce/core/tracking-signals";

export const WEBHOOK_EVENT_TYPES = Object.freeze([
  "triage.completed",
  "message.sent",
  "bounce.detected",
  "complaint.received",
  "unsubscribe.received",
  "contact.suppressed",
  "draft.created",
  "draft.approved",
  "enrollment.started",
  "enrollment.completed",
  "enrollment.stopped",
  "campaign.launched",
  "campaign.paused",
  "campaign.archived",
  "research.completed",
  "meeting.booked",
  "meeting.cancelled",
  "mailbox.paused",
  "tracking.classified",
] as const);

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export const TEST_EVENT_TYPE = "webhook.test";

export function isWebhookEventType(value: string): value is WebhookEventType {
  return (WEBHOOK_EVENT_TYPES as readonly string[]).includes(value);
}

/** Whether `event` goes to endpoints at all: `tracking.classified` only when a person is behind it. */
export function isDeliverable(event: EventEnvelope): boolean {
  if (event.workspaceId === null || !isWebhookEventType(event.type)) return false;
  if (event.type !== "tracking.classified") return true;
  return triggersAutomations(event.payload["label"] as TrackingLabel | null);
}
