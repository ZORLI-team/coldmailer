/**
 * What a tracking domain is (F-045): a hostname of the company's own domain
 * (such as `track.brightside.com`) that Cloudflare for SaaS serves for this
 * instance, the website its root path redirects to, and how Cloudflare's
 * hostname and certificate statuses read as Pending, Active or Paused.
 */
import type { TrackingDomainStatus } from "@ce/db";
import { normalizeDomain } from "../domains/model.ts";

export type { TrackingDomainStatus };

export const CHECK_TRIGGERS = Object.freeze(["added", "on_demand", "scheduled"] as const);
export type CheckTrigger = (typeof CHECK_TRIGGERS)[number];

/**
 * What is wrong with a tracking domain, as a stable code:
 * - `cname_pending`: Cloudflare has not seen the CNAME yet (or no longer does);
 * - `cname_moved`: the CNAME points somewhere else now;
 * - `certificate_pending`: the certificate is being validated or issued;
 * - `certificate_failed`: the certificate expired, was removed or could not be issued;
 * - `hostname_removed`: the custom hostname is gone from Cloudflare;
 * - `blocked`: Cloudflare blocked the hostname.
 */
export const TRACKING_PROBLEMS = Object.freeze([
  "cname_pending",
  "cname_moved",
  "certificate_pending",
  "certificate_failed",
  "hostname_removed",
  "blocked",
] as const);
export type TrackingProblem = (typeof TRACKING_PROBLEMS)[number];

/** The audit log's subject of a tracking domain. */
export const subjectOf = (id: string) => `tracking_domain:${id}`;

/** The hostname as stored (lower case, no trailing dot), or null when it is not one. */
export function normalizeHostname(input: string): string | null {
  return normalizeDomain(input);
}

/** The website a hostname's root redirects to by default: its parent domain, over https. */
export function defaultWebsite(hostname: string): string {
  const labels = hostname.split(".");
  const parent = labels.length > 2 ? labels.slice(1).join(".") : hostname;
  return `https://${parent}`;
}

/** An https URL without credentials, as stored; null when it is not one. */
export function normalizeWebsite(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    // Not a URL at all.
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  if (normalizeDomain(url.hostname) === null) return null;
  return url.toString();
}

/** Whether `host` is `zone` or one of its subdomains. */
export function withinZone(host: string, zone: string): boolean {
  return host === zone || host.endsWith(`.${zone}`);
}

const HOSTNAME_LIVE = new Set(["active", "active_redeploying"]);
const HOSTNAME_BLOCKED = new Set(["blocked", "pending_blocked", "test_blocked"]);
const HOSTNAME_REMOVED = new Set(["deleted", "pending_deletion"]);
const CERTIFICATE_LIVE = new Set(["active", "pending_expiration"]);
const CERTIFICATE_FAILED = new Set([
  "expired",
  "deleted",
  "inactive",
  "deactivating",
  "pending_deletion",
  "initializing_timed_out",
  "validation_timed_out",
  "issuance_timed_out",
  "deployment_timed_out",
  "deletion_timed_out",
]);

/** Cloudflare's view of a custom hostname, or null when it is gone. */
export interface HostnameState {
  status: string;
  certificateStatus: string | null;
}

/** What is wrong with the hostname as Cloudflare sees it; null when it serves with a live certificate. */
export function problemOf(state: HostnameState | null): TrackingProblem | null {
  if (state === null || HOSTNAME_REMOVED.has(state.status)) return "hostname_removed";
  if (HOSTNAME_BLOCKED.has(state.status)) return "blocked";
  if (state.status === "moved") return "cname_moved";
  if (!HOSTNAME_LIVE.has(state.status)) return "cname_pending";
  const certificate = state.certificateStatus ?? "";
  if (CERTIFICATE_LIVE.has(certificate)) return null;
  return CERTIFICATE_FAILED.has(certificate) ? "certificate_failed" : "certificate_pending";
}

/**
 * The status after a check: Active when nothing is wrong; otherwise Paused
 * once it has been active (tracking for new emails stops), else Pending.
 */
export function statusAfter(
  previous: TrackingDomainStatus,
  problem: TrackingProblem | null,
): TrackingDomainStatus {
  if (problem === null) return "active";
  return previous === "pending" ? "pending" : "paused";
}
