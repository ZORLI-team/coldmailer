/**
 * The record to add for each check that did not pass (the story of F-022:
 * the admin sees exactly which record is missing and copies it). The value
 * is given when it can be known: MX, SPF and DKIM depend on the mail
 * provider, so they come from the domain's Google or Microsoft mailboxes;
 * DMARC starts at `p=none`, which reports without rejecting. SPF and DMARC
 * are the records Cloudflare can write for the admin (AC-F022-4). Microsoft
 * 365 publishes DKIM keys behind CNAME records at `selector1` and
 * `selector2` (CR-139), so its DKIM fix is a CNAME, whose target the admin
 * copies from Microsoft's Defender portal.
 */
import type { MailboxProvider } from "@ce/db";
import type { DomainMailbox } from "./mailboxes.ts";
import { selectorsFor } from "./mailboxes.ts";
import type { DnsRecordKind, DomainChecks } from "./model.ts";

export interface RecordFix {
  type: "MX" | "TXT" | "CNAME";
  /** The full name the record goes on. */
  host: string;
  /** The record's value, or null when only the mail provider can give it (a DKIM key). */
  value: string | null;
  /** Cloudflare can write it (SPF and DMARC with a known value, when missing). */
  writable: boolean;
}

export const DMARC_STARTER = "v=DMARC1; p=none";

const MICROSOFT_SELECTORS: ReadonlySet<string> = new Set(["selector1", "selector2"]);

const SPF_INCLUDES: Readonly<Partial<Record<MailboxProvider, string>>> = {
  google: "include:_spf.google.com",
  microsoft: "include:spf.protection.outlook.com",
};

/** The SPF record for the domain's providers, or null without a Google or Microsoft mailbox. */
export function spfFor(providers: readonly MailboxProvider[]): string | null {
  const includes = [...new Set(providers.flatMap((provider) => SPF_INCLUDES[provider] ?? []))];
  return includes.length === 0 ? null : `v=spf1 ${includes.join(" ")} ~all`;
}

function mxFor(domain: string, providers: readonly MailboxProvider[]): string | null {
  if (providers.includes("google")) return "1 smtp.google.com";
  if (providers.includes("microsoft"))
    return `0 ${domain.replaceAll(".", "-")}.mail.protection.outlook.com`;
  return null;
}

export function fixFor(
  kind: DnsRecordKind,
  domain: string,
  checks: DomainChecks,
  named: string | null,
  mailboxes: readonly DomainMailbox[],
): RecordFix | null {
  const check = checks[kind];
  if (check.status === "pass" || check.status === "lookup_failed") return null;
  const providers = mailboxes.map((mailbox) => mailbox.provider);
  const missing = check.status === "missing";
  switch (kind) {
    case "mx":
      return { type: "MX", host: domain, value: mxFor(domain, providers), writable: false };
    case "spf": {
      const value = missing ? spfFor(providers) : null;
      return { type: "TXT", host: domain, value, writable: value !== null };
    }
    case "dkim": {
      const selector = check.selector ?? selectorsFor(named, mailboxes)[0] ?? "default";
      const microsoft = providers.includes("microsoft") && MICROSOFT_SELECTORS.has(selector);
      return {
        type: microsoft ? "CNAME" : "TXT",
        host: `${selector}._domainkey.${domain}`,
        value: null,
        writable: false,
      };
    }
    case "dmarc":
      return { type: "TXT", host: `_dmarc.${domain}`, value: DMARC_STARTER, writable: missing };
  }
}
