/** How a tracking domain's status and problem read on the screen. */
import type { TrackingDomainsWord } from "./messages.ts";
import type { TrackingDomain } from "../queries.ts";

type Tone = "positive" | "caution" | "waiting" | "critical";

export const STATUS: Readonly<
  Record<TrackingDomain["status"], { label: TrackingDomainsWord; tone: Tone }>
> = {
  pending: { label: "trackingDomains.status.pending", tone: "waiting" },
  active: { label: "trackingDomains.status.active", tone: "positive" },
  paused: { label: "trackingDomains.status.paused", tone: "critical" },
};

const ADVICE: Readonly<Record<NonNullable<TrackingDomain["problem"]>, TrackingDomainsWord>> = {
  cname_pending: "trackingDomains.advice.cname_pending",
  cname_moved: "trackingDomains.advice.cname_moved",
  certificate_pending: "trackingDomains.advice.certificate_pending",
  certificate_failed: "trackingDomains.advice.certificate_failed",
  hostname_removed: "trackingDomains.advice.hostname_removed",
  blocked: "trackingDomains.advice.blocked",
};

/** What to do about a domain that is not active, in a sentence. */
export function adviceOf(domain: TrackingDomain): TrackingDomainsWord {
  return domain.problem === null ? "trackingDomains.advice.unchecked" : ADVICE[domain.problem];
}
