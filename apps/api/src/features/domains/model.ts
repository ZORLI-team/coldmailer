/**
 * What a sending domain is (F-022): a lower-case host name with at least two
 * labels, checked for four DNS records (MX, SPF, DKIM, DMARC), and the
 * moments a check runs.
 */
import type { SendingDomainStatus, StoredDomainChecks, StoredRecordCheck } from "@ce/db";

export const DNS_RECORDS = Object.freeze(["mx", "spf", "dkim", "dmarc"] as const);
export type DnsRecordKind = (typeof DNS_RECORDS)[number];

export const CHECK_TRIGGERS = Object.freeze([
  "added",
  "on_demand",
  "daily",
  "records_written",
] as const);
export type CheckTrigger = (typeof CHECK_TRIGGERS)[number];

export type DomainStatus = SendingDomainStatus;
export type RecordCheck = StoredRecordCheck;
export type DomainChecks = StoredDomainChecks;

/** The audit log's and the events' subject of a domain. */
export const subjectOf = (id: string) => `domain:${id}`;

const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
/** RFC 1035: the longest label and name, in characters. */
const LONGEST_LABEL = 63;
const LONGEST_NAME = 253;

/**
 * The domain as stored: lower case, without spaces or a trailing dot. Null
 * when it is not a host name with at least two labels (an address, a URL or
 * an IP address is not a domain).
 */
export function normalizeDomain(input: string): string | null {
  const domain = input.trim().toLowerCase().replace(/\.$/, "");
  if (domain.length === 0 || domain.length > LONGEST_NAME) return null;
  const labels = domain.split(".");
  if (labels.length < 2) return null;
  if (!labels.every((label) => label.length <= LONGEST_LABEL && LABEL.test(label))) return null;
  // The last label (the TLD) is never all digits, so an IPv4 address is refused.
  if (/^\d+$/.test(labels[labels.length - 1] ?? "")) return null;
  return domain;
}

/** The domain part of an email address, lower case. */
export function domainOfAddress(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

/** A DKIM selector: one or more DNS labels, such as `google` or `s1.mail`. */
export function normalizeSelector(input: string): string | null {
  const selector = input.trim().toLowerCase();
  if (selector.length === 0) return null;
  return selector.split(".").every((label) => LABEL.test(label)) ? selector : null;
}

/** The records of a check that did not pass, in the order MX, SPF, DKIM, DMARC. */
export function failedRecords(checks: DomainChecks): DnsRecordKind[] {
  return DNS_RECORDS.filter((kind) => checks[kind].status !== "pass");
}
