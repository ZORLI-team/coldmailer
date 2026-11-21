/**
 * The labels of an open or a click (F-047, docs/REFERENCE.md, Tracking
 * labels): Machine, Likely a person and A person, and why each was given.
 * Only A person may trigger automations (AC-F047-2); opens are never used
 * for decisions.
 */
export const TRACKING_LABELS = Object.freeze(["machine", "likely_person", "person"] as const);
export type TrackingLabel = (typeof TRACKING_LABELS)[number];

/** The labels a report shows unless asked for every event (AC-F047-2). */
export const PEOPLE_LABELS: readonly TrackingLabel[] = Object.freeze(["person", "likely_person"]);

export const TRACKING_LABEL_REASONS = Object.freeze([
  /** A HEAD request: a link checker, never a person's browser. */
  "head_request",
  /** No user agent at all: every browser and mail app sends one. */
  "no_user_agent",
  "scanner_user_agent",
  "vendor_network",
  /** The open image fetched through a privacy relay moments after delivery. */
  "relay_at_delivery",
  /** Through a privacy relay later: someone may have opened it, or not. */
  "relay",
  "image_proxy",
  /** A click within seconds of delivery before any open by someone. */
  "click_before_open",
  /** Several links of the message clicked within a second or two. */
  "click_burst",
  /** An ordinary browser, but inside the delivery burst. */
  "at_delivery",
  /** A client that is neither a known scanner nor an ordinary browser. */
  "unknown_client",
  "browser",
  /** The message was answered: its earlier opens were a person (AC-F047-3). */
  "reply",
] as const);
export type TrackingLabelReason = (typeof TRACKING_LABEL_REASONS)[number];

/** Whether an event with this label may trigger an automation (AC-F047-2). */
export function triggersAutomations(label: TrackingLabel | null): boolean {
  return label === "person";
}
