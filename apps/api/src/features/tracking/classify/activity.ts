/**
 * One message's opens and clicks as a report shows them (AC-F047-2): only
 * people (A person and Likely a person) unless asked for every event, then
 * Machine and not yet classified too. Newest first, at most
 * TRACKING_ACTIVITY_EVENTS_MAX. Labels and times only: never the network,
 * address or user agent a request came from.
 */
import { TRACKING_ACTIVITY_EVENTS_MAX } from "@ce/core/constants";
import {
  PEOPLE_LABELS,
  TRACKING_LABEL_REASONS,
  type TrackingLabel,
  type TrackingLabelReason,
} from "@ce/core/tracking-signals";
import { and, desc, eq, inArray, trackingEvents, type ScopedRepository } from "@ce/db";

export const ACTIVITY_INCLUDES = Object.freeze(["people", "all"] as const);
export type ActivityInclude = (typeof ACTIVITY_INCLUDES)[number];

export interface ActivityEvent {
  readonly id: string;
  readonly kind: "open" | "click";
  readonly linkPosition: number | null;
  readonly label: TrackingLabel | null;
  readonly reason: TrackingLabelReason | null;
  readonly occurredAt: number;
}

export interface MessageActivity {
  readonly messageId: string;
  readonly include: ActivityInclude;
  readonly opens: number;
  readonly clicks: number;
  readonly events: ActivityEvent[];
  /** More events than listed. */
  readonly more: boolean;
}

function reasonOf(value: string | null): TrackingLabelReason | null {
  return TRACKING_LABEL_REASONS.find((reason) => reason === value) ?? null;
}

export async function messageActivity(
  workspace: ScopedRepository,
  messageId: string,
  include: ActivityInclude,
): Promise<MessageActivity> {
  const ofMessage = eq(trackingEvents.messageId, messageId);
  const rows = await workspace.select(trackingEvents, {
    where:
      include === "all"
        ? ofMessage
        : and(ofMessage, inArray(trackingEvents.label, [...PEOPLE_LABELS])),
    orderBy: [desc(trackingEvents.occurredAt), desc(trackingEvents.id)],
    limit: TRACKING_ACTIVITY_EVENTS_MAX + 1,
  });
  const events = rows.slice(0, TRACKING_ACTIVITY_EVENTS_MAX).map((row) => ({
    id: row.id,
    kind: row.kind,
    linkPosition: row.linkPosition,
    label: row.label,
    reason: reasonOf(row.labelReason),
    occurredAt: row.occurredAt,
  }));
  return {
    messageId,
    include,
    opens: events.filter((event) => event.kind === "open").length,
    clicks: events.filter((event) => event.kind === "click").length,
    events,
    more: rows.length > TRACKING_ACTIVITY_EVENTS_MAX,
  };
}
