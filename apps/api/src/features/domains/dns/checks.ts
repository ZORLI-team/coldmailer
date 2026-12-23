/**
 * The four checks of a sending domain (AC-F022-1), over any resolver:
 *
 * - MX: at least one MX record (a null MX, `0 .`, says the domain takes no mail);
 * - SPF: exactly one `v=spf1` TXT record on the domain, not ending in `+all`;
 * - DKIM: a key (`p=` not empty) at `<selector>._domainkey.<domain>` for the
 *   first of the selectors that has one;
 * - DMARC: exactly one `v=DMARC1` TXT record at `_dmarc.<domain>`, with a
 *   policy. Without one, receivers use the nearest parent domain's record
 *   (the DMARC tree walk, CR-139), so a subdomain under a parent with a
 *   policy passes and is never offered a `p=none` of its own. A record without
 *   an address for reports (`rua`) passes with the warning `no_reports`
 *   (CR-168): it never stops a domain that can send.
 *
 * A record is `pass`, `missing`, `invalid` (with a problem code) or
 * `lookup_failed` when the resolver could not answer. The overall outcome is
 * `passing` when all four pass, `failing` when one is missing or invalid,
 * else `inconclusive`.
 */
import { DNS_RECORDS, type DomainChecks, type RecordCheck } from "../model.ts";
import type { DnsAnswer, DnsResolver } from "./resolver.ts";

export type CheckOutcome = "passing" | "failing" | "inconclusive";

const SPF = /^v=spf1(\s|$)/i;
const SPF_ALLOWS_ANYONE = /(^|\s)\+?all\s*$/i;
const DMARC = /^v=DMARC1\s*(;|$)/i;
const DMARC_POLICY = /(^|;)\s*p\s*=\s*(none|quarantine|reject)\s*(;|$)/i;
const DMARC_REPORTS = /(^|;)\s*rua\s*=\s*mailto:[^;\s]+@[^;\s]+/i;
const DKIM_KEY = /(^|;)\s*p\s*=\s*([^;\s]*)/i;
const NULL_MX = /^0\s+\.?$/;

const failed = (): RecordCheck => ({
  status: "lookup_failed",
  problem: null,
  found: [],
  selector: null,
});
const missing = (): RecordCheck => ({
  status: "missing",
  problem: null,
  found: [],
  selector: null,
});
const invalid = (problem: string, found: string[]): RecordCheck => ({
  status: "invalid",
  problem,
  found,
  selector: null,
});
const pass = (found: string[], selector: string | null = null): RecordCheck => ({
  status: "pass",
  problem: null,
  found,
  selector,
});

export function checkMx(answer: DnsAnswer): RecordCheck {
  if (answer.status === "failed") return failed();
  const found = [...answer.records].sort();
  if (found.length === 0) return missing();
  if (found.every((record) => NULL_MX.test(record))) return invalid("null_mx", found);
  return pass(found);
}

export function checkSpf(answer: DnsAnswer): RecordCheck {
  if (answer.status === "failed") return failed();
  const found = answer.records.filter((record) => SPF.test(record.trim()));
  if (found.length === 0) return missing();
  if (found.length > 1) return invalid("multiple_records", found);
  if (found.some((record) => SPF_ALLOWS_ANYONE.test(record)))
    return invalid("allows_anyone", found);
  return pass(found);
}

export function checkDmarc(answer: DnsAnswer): RecordCheck {
  if (answer.status === "failed") return failed();
  const found = answer.records.filter((record) => DMARC.test(record.trim()));
  if (found.length === 0) return missing();
  if (found.length > 1) return invalid("multiple_records", found);
  if (!found.every((record) => DMARC_POLICY.test(record))) return invalid("no_policy", found);
  if (!found.some((record) => DMARC_REPORTS.test(record)))
    return { ...pass(found), warning: "no_reports" };
  return pass(found);
}

/** DKIM over `selectors`, in order, stopping at the first with a key. Keys are not kept. */
export async function checkDkim(
  resolver: DnsResolver,
  domain: string,
  selectors: readonly string[],
): Promise<RecordCheck> {
  let lookupFailed = false;
  let revoked: string | null = null;
  for (const selector of selectors) {
    const answer = await resolver.lookup(`${selector}._domainkey.${domain}`, "TXT");
    if (answer.status === "failed") {
      lookupFailed = true;
      continue;
    }
    const keys = answer.records.map((record) => DKIM_KEY.exec(record)?.[2]);
    if (keys.some((key) => key !== undefined && key.length > 0)) return pass([], selector);
    if (keys.some((key) => key !== undefined)) revoked ??= selector;
  }
  if (revoked !== null) return { ...invalid("key_revoked", []), selector: revoked };
  return lookupFailed ? failed() : missing();
}

/** The parents of `domain` a DMARC tree walk reads, nearest first, never the top-level domain. */
export function parentDomains(domain: string): string[] {
  const labels = domain.split(".");
  return labels.slice(1, -1).map((_label, index) => labels.slice(index + 1).join("."));
}

/** DMARC on `domain`, else on its nearest parent that has a record. */
export async function checkDmarcTree(resolver: DnsResolver, domain: string): Promise<RecordCheck> {
  const own = checkDmarc(await resolver.lookup(`_dmarc.${domain}`, "TXT"));
  if (own.status !== "missing") return own;
  for (const parent of parentDomains(domain)) {
    const inherited = checkDmarc(await resolver.lookup(`_dmarc.${parent}`, "TXT"));
    if (inherited.status === "missing") continue;
    return inherited.status === "pass" ? { ...inherited, foundOn: `_dmarc.${parent}` } : own;
  }
  return own;
}

export async function checkDomain(
  resolver: DnsResolver,
  domain: string,
  selectors: readonly string[],
): Promise<DomainChecks> {
  const [mx, spf, dmarc, dkim] = await Promise.all([
    resolver.lookup(domain, "MX").then(checkMx),
    resolver.lookup(domain, "TXT").then(checkSpf),
    checkDmarcTree(resolver, domain),
    checkDkim(resolver, domain, selectors),
  ]);
  return { mx, spf, dkim, dmarc };
}

export function outcomeOf(checks: DomainChecks): CheckOutcome {
  const statuses = DNS_RECORDS.map((kind) => checks[kind].status);
  if (statuses.every((status) => status === "pass")) return "passing";
  if (statuses.some((status) => status === "missing" || status === "invalid")) return "failing";
  return "inconclusive";
}
