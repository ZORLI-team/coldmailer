/**
 * The MX check (AC-F039-2): a domain with at least one MX record takes
 * mail; one with none, or only a null MX (`0 .`, RFC 7505), does not;
 * when the resolver cannot answer nothing is known. Lookups go through the
 * instance's DNS-over-HTTPS resolver (the `dns_resolver` setting, as the
 * sending domain checks do), each domain asked once per run.
 */
import type { DnsResolver } from "../../domains/index.ts";
import type { ContactEmailChecks } from "@ce/db";

export type MxStatus = Exclude<ContactEmailChecks["mx"], "skipped">;

const NULL_MX = /^\d+\s+\.?$/;

export async function mxStatusOf(resolver: DnsResolver, domain: string): Promise<MxStatus> {
  const answer = await resolver.lookup(domain, "MX");
  if (answer.status === "failed") return "failed";
  return answer.records.some((record) => !NULL_MX.test(record.trim())) ? "found" : "none";
}

/** Asks each domain once; later asks answer the first one's result. */
export function memoizedMx(resolver: DnsResolver): (domain: string) => Promise<MxStatus> {
  const asked = new Map<string, Promise<MxStatus>>();
  return (domain) => {
    const known = asked.get(domain);
    if (known !== undefined) return known;
    const answer = mxStatusOf(resolver, domain);
    asked.set(domain, answer);
    return answer;
  };
}
