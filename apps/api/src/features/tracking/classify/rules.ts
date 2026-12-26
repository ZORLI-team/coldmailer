/**
 * The labelling rules (F-047, docs/REFERENCE.md, Tracking labels), pure:
 * one open or click, with when its message was sent and the message's
 * other opens and clicks, gets Machine, Likely a person or A person, and
 * the reason. Signals come from the versioned file (AC-F047-1); timing
 * from TRACKING_DELIVERY_BURST_SECONDS and TRACKING_CLICK_BURST_SECONDS.
 *
 * - HEAD, no user agent, a scanner user agent: Machine.
 * - Opens: Google's image proxy is Likely a person; a privacy relay is a
 *   Machine within the delivery burst and Likely a person after it.
 * - A security vendor network: Machine.
 * - Clicks: within the delivery burst before any open by someone, or on a
 *   different link of the message within TRACKING_CLICK_BURST_SECONDS of
 *   another click: Machine.
 * - An ordinary browser: A person outside the delivery burst, Likely a
 *   person inside it; any other client: Likely a person.
 *
 * A reply upgrades the message's earlier opens to A person (AC-F047-3);
 * that is the reply handler's, not a rule here.
 */
import { TRACKING_CLICK_BURST_SECONDS, TRACKING_DELIVERY_BURST_SECONDS } from "@ce/core/constants";
import type {
  TrackingLabel,
  TrackingLabelReason,
  TrackingSignals,
} from "@ce/core/tracking-signals";
import { MS_PER_SECOND } from "@ce/core/time";

/** An open or click as `tracking_events` stores it. */
export interface TrackingHit {
  readonly kind: "open" | "click";
  readonly method: string;
  readonly userAgent: string | null;
  readonly asn: number | null;
  /** The clicked link's position; null for an open. */
  readonly linkPosition: number | null;
  readonly occurredAt: number;
}

/** What the rest of the message says: when it was sent and its other opens and clicks. */
export interface HitContext {
  readonly sentAt: number | null;
  readonly others: readonly TrackingHit[];
}

export interface Verdict {
  readonly label: TrackingLabel;
  readonly reason: TrackingLabelReason;
}

const verdict = (label: TrackingLabel, reason: TrackingLabelReason): Verdict => ({ label, reason });

function atDelivery(hit: TrackingHit, sentAt: number | null): boolean {
  if (sentAt === null) return false;
  const after = hit.occurredAt - sentAt;
  return after >= 0 && after <= TRACKING_DELIVERY_BURST_SECONDS * MS_PER_SECOND;
}

/** The label of an open, which needs nothing but itself and when its message was sent. */
function openVerdict(hit: TrackingHit, sentAt: number | null, signals: TrackingSignals): Verdict {
  const matched = signals.match(hit);
  if (matched.imageProxy !== null) return verdict("likely_person", "image_proxy");
  if (matched.relay !== null)
    return atDelivery(hit, sentAt)
      ? verdict("machine", "relay_at_delivery")
      : verdict("likely_person", "relay");
  if (matched.vendorNetwork !== null) return verdict("machine", "vendor_network");
  return clientVerdict(hit, sentAt, matched.browser);
}

function clientVerdict(hit: TrackingHit, sentAt: number | null, browser: boolean): Verdict {
  if (!browser) return verdict("likely_person", "unknown_client");
  return atDelivery(hit, sentAt)
    ? verdict("likely_person", "at_delivery")
    : verdict("person", "browser");
}

/** Whether another link of the message was clicked within TRACKING_CLICK_BURST_SECONDS of `hit`. */
export function inClickBurst(hit: TrackingHit, others: readonly TrackingHit[]): boolean {
  return others.some(
    (other) =>
      other.kind === "click" &&
      other.linkPosition !== hit.linkPosition &&
      Math.abs(other.occurredAt - hit.occurredAt) <= TRACKING_CLICK_BURST_SECONDS * MS_PER_SECOND,
  );
}

function clickVerdict(hit: TrackingHit, context: HitContext, signals: TrackingSignals): Verdict {
  const matched = signals.match(hit);
  if (matched.vendorNetwork !== null) return verdict("machine", "vendor_network");
  const openedBySomeone = context.others.some(
    (other) =>
      other.kind === "open" &&
      other.occurredAt <= hit.occurredAt &&
      classifyHit(other, { sentAt: context.sentAt, others: [] }, signals).label !== "machine",
  );
  if (atDelivery(hit, context.sentAt) && !openedBySomeone)
    return verdict("machine", "click_before_open");
  if (inClickBurst(hit, context.others)) return verdict("machine", "click_burst");
  return clientVerdict(hit, context.sentAt, matched.browser);
}

/** The verdict the request alone gives (HEAD, no user agent, a scanner); null when it gives none. */
function requestVerdict(hit: TrackingHit, signals: TrackingSignals): Verdict | null {
  if (hit.method === "HEAD") return verdict("machine", "head_request");
  if (hit.userAgent === null || hit.userAgent.trim() === "")
    return verdict("machine", "no_user_agent");
  if (signals.match(hit).scannerUserAgent) return verdict("machine", "scanner_user_agent");
  return null;
}

/** The label of one open or click (AC-F047-1). */
export function classifyHit(
  hit: TrackingHit,
  context: HitContext,
  signals: TrackingSignals,
): Verdict {
  const fromRequest = requestVerdict(hit, signals);
  if (fromRequest !== null) return fromRequest;
  return hit.kind === "open"
    ? openVerdict(hit, context.sentAt, signals)
    : clickVerdict(hit, context, signals);
}
