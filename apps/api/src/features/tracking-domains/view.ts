/**
 * A tracking domain as Settings: tracking domains shows it (AC-F045-1): its
 * status (Pending, Active, Paused) with what is wrong, the CNAME record to
 * add at the company's DNS host, where its root redirects, and whether new
 * emails are tracked through it.
 */
import type { TrackingDomainStatus, TrackingProblem } from "./model.ts";
import type { TrackingDomainRow } from "./store.ts";

export interface TrackingDomainView {
  id: string;
  hostname: string;
  websiteUrl: string;
  status: TrackingDomainStatus;
  problem: TrackingProblem | null;
  hostnameStatus: string | null;
  certificateStatus: string | null;
  checkedAt: number | null;
  activeSince: number | null;
  pausedSince: number | null;
  /** The record to add: the hostname as a CNAME to the instance's target (null while not set up). */
  cname: { type: "CNAME"; host: string; value: string | null };
  /** New emails use it (AC-F045-3): only while active. */
  tracking: boolean;
}

export function viewOf(row: TrackingDomainRow, cnameTarget: string | null): TrackingDomainView {
  return {
    id: row.id,
    hostname: row.hostname,
    websiteUrl: row.websiteUrl,
    status: row.status,
    problem: row.problem as TrackingProblem | null,
    hostnameStatus: row.hostnameStatus,
    certificateStatus: row.certificateStatus,
    checkedAt: row.checkedAt,
    activeSince: row.activeSince,
    pausedSince: row.pausedSince,
    cname: { type: "CNAME", host: row.hostname, value: cnameTarget },
    tracking: row.status === "active",
  };
}
