/**
 * Whether a public list of domains seen in spam names the domain (CR-252,
 * D-029), asked over the same resolver as the DNS checks. A list is asked
 * only if its operator allows free use by a commercial product: NordSpam
 * does. Spamhaus, SURBL and URIBL do not, so they are not asked here.
 *
 * Lists turn away resolvers they do not want by answering nothing, or by
 * answering "listed" for every name. So each answer counts only while the
 * list's own test entry is listed and its never-listed name is not (RFC
 * 5782); otherwise the result is `unknown`. A listing is a warning: it never
 * stops sends.
 */
import type { StoredBlocklistCheck } from "@ce/db";
import type { DnsAnswer, DnsResolver } from "./resolver.ts";

interface Blocklist {
  readonly list: StoredBlocklistCheck["list"];
  readonly zone: string;
  /** The address it answers for a listed domain. */
  readonly listed: string;
}

const BLOCKLISTS: readonly Blocklist[] = Object.freeze([
  { list: "nordspam", zone: "dbl.nordspam.com", listed: "127.0.0.2" },
]);
/** RFC 5782: the entry every domain list holds, and the one none may hold. */
const ALWAYS_LISTED = "test";
const NEVER_LISTED = "invalid";

async function askOne(
  resolver: DnsResolver,
  { list, zone, listed }: Blocklist,
  domain: string,
): Promise<StoredBlocklistCheck> {
  const ask = (name: string) => resolver.lookup(`${name}.${zone}`, "A");
  const names = (answer: DnsAnswer) => answer.status === "ok" && answer.records.includes(listed);
  const [found, always, never] = await Promise.all([
    ask(domain),
    ask(ALWAYS_LISTED),
    ask(NEVER_LISTED),
  ]);
  const works = names(always) && never.status === "ok" && never.records.length === 0;
  if (!works || found.status === "failed") return { list, status: "unknown" };
  if (names(found)) return { list, status: "listed" };
  // Any other address is the list's way of saying something else, such as a refusal.
  return { list, status: found.records.length === 0 ? "clear" : "unknown" };
}

export function checkBlocklists(
  resolver: DnsResolver,
  domain: string,
): Promise<StoredBlocklistCheck[]> {
  return Promise.all(BLOCKLISTS.map((blocklist) => askOne(resolver, blocklist, domain)));
}
