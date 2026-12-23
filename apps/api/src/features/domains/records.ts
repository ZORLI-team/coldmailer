/**
 * The record to add for each check that did not pass (the story of F-022:
 * the admin sees exactly which record is missing and copies it). The value
 * is given when it can be known: MX, SPF and DKIM depend on the mail
 * provider, so they come from the domain's Google mailboxes; DMARC starts at
 * `p=none`, which reports without rejecting, with the domain's first mailbox
 * as the address for the reports (`rua`, CR-168): a mailbox on the domain
 * needs no permission record elsewhere. A DMARC record that passes without
 * that address gets its own text back with one added. SPF and DMARC are the records
 * Cloudflare can write for the admin (AC-F022-4).
 */
import type { MailboxProvider } from "@ce/db";
import type { DomainMailbox } from "./mailboxes.ts";
import { selectorsFor } from "./mailboxes.ts";
import type { DnsRecordKind, DomainChecks } from "./model.ts";

export interface RecordFix {
  type: "MX" | "TXT";
  /** The full name the record goes on. */
  host: string;
  /** The record's value, or null when only the mail provider can give it (a DKIM key). */
  value: string | null;
  /** Cloudflare can write it (SPF and DMARC with a known value, when missing). */
  writable: boolean;
}

export const DMARC_STARTER = "v=DMARC1; p=none";

/** Addresses that stand in a DMARC record as they are; others would need encoding. */
const PLAIN_ADDRESS = /^[\w.+-]+@[\w.-]+$/;

function reportsTo(mailboxes: readonly DomainMailbox[]): string | null {
  return mailboxes.find((mailbox) => PLAIN_ADDRESS.test(mailbox.address))?.address ?? null;
}

/** `record` with its reports (`rua`) sent to `address`; its other tags stay as they are. */
export function withReports(record: string, address: string): string {
  const tags = record
    .split(";")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0 && !/^rua\s*=/i.test(tag));
  return [...tags, `rua=mailto:${address}`].join("; ");
}

/** The DMARC record to start with. */
export function dmarcFor(mailboxes: readonly DomainMailbox[]): string {
  const address = reportsTo(mailboxes);
  return address === null ? DMARC_STARTER : withReports(DMARC_STARTER, address);
}

/** The change that lifts a passing record's warning, or null when it has none. */
function improvementFor(
  domain: string,
  check: DomainChecks[DnsRecordKind],
  mailboxes: readonly DomainMailbox[],
): RecordFix | null {
  if (check.warning === undefined) return null;
  const address = reportsTo(mailboxes);
  const [record] = check.found;
  return {
    type: "TXT",
    host: check.foundOn ?? `_dmarc.${domain}`,
    value: address === null || record === undefined ? null : withReports(record, address),
    writable: false,
  };
}

const SPF_INCLUDES: Readonly<Partial<Record<MailboxProvider, string>>> = {
  google: "include:_spf.google.com",
};

/** The SPF record for the domain's providers, or null without a Google mailbox. */
export function spfFor(providers: readonly MailboxProvider[]): string | null {
  const includes = [...new Set(providers.flatMap((provider) => SPF_INCLUDES[provider] ?? []))];
  return includes.length === 0 ? null : `v=spf1 ${includes.join(" ")} ~all`;
}

function mxFor(providers: readonly MailboxProvider[]): string | null {
  return providers.includes("google") ? "1 smtp.google.com" : null;
}

export function fixFor(
  kind: DnsRecordKind,
  domain: string,
  checks: DomainChecks,
  named: string | null,
  mailboxes: readonly DomainMailbox[],
): RecordFix | null {
  const check = checks[kind];
  if (check.status === "pass") return improvementFor(domain, check, mailboxes);
  if (check.status === "lookup_failed") return null;
  const providers = mailboxes.map((mailbox) => mailbox.provider);
  const missing = check.status === "missing";
  switch (kind) {
    case "mx":
      return { type: "MX", host: domain, value: mxFor(providers), writable: false };
    case "spf": {
      const value = missing ? spfFor(providers) : null;
      return { type: "TXT", host: domain, value, writable: value !== null };
    }
    case "dkim": {
      const selector = check.selector ?? selectorsFor(named, mailboxes)[0] ?? "default";
      return {
        type: "TXT",
        host: `${selector}._domainkey.${domain}`,
        value: null,
        writable: false,
      };
    }
    case "dmarc":
      return {
        type: "TXT",
        host: `_dmarc.${domain}`,
        value: dmarcFor(mailboxes),
        writable: missing,
      };
  }
}
