/**
 * The DNS port (T-028 step 2): what the checks ask, and what they get back.
 * The domains feature resolves over DNS-over-HTTPS (`./doh.ts`); the Workers
 * tests answer from a fake zone (`../fixtures/fake-dns.ts`), so no test asks
 * a real resolver.
 */
export type DnsRecordType = "A" | "MX" | "TXT";

/**
 * `ok`: the name was resolved; `records` is empty when it has none of that
 * type or does not exist (NXDOMAIN). `failed`: the resolver could not answer
 * (unreachable, timed out, SERVFAIL, unreadable), so nothing is known.
 */
export type DnsAnswer = { status: "ok"; records: string[] } | { status: "failed" };

export interface DnsResolver {
  /** TXT records come back with their strings joined; MX as `<preference> <host>`. */
  lookup(name: string, type: DnsRecordType): Promise<DnsAnswer>;
}
