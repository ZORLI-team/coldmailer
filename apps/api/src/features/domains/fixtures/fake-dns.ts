/**
 * A fake DNS-over-HTTPS resolver and a fake Cloudflare API behind one
 * `fetch`, for the Workers tests: the resolver answers from an in-memory
 * zone in the JSON format Cloudflare's and Google's resolvers use; names can
 * be made to fail (SERVFAIL) or the resolver unreachable. The Cloudflare
 * side (`./fake-cloudflare.ts`) writes into the same zone, so a written
 * record is seen by the next check. No real host is ever asked.
 */
import { createFakeCloudflare, type FakeCloudflare } from "./fake-cloudflare.ts";

const TYPES = { A: 1, MX: 15, TXT: 16 } as const;
type RecordType = keyof typeof TYPES;

export interface FakeDns {
  /** Sets a name's records of a type (replacing them); TXT values unquoted. */
  set(name: string, type: RecordType, records: readonly string[]): void;
  /** Adds one record. */
  add(name: string, type: RecordType, record: string): void;
  remove(name: string, type: RecordType): void;
  /** Answers SERVFAIL for this name. */
  failing: Set<string>;
  /** Every request fails to connect. */
  unreachable: boolean;
  /** The `name type` pairs asked, in order. */
  asked: string[];
  /** Hosts any request went to. */
  hosts: Set<string>;
  cloudflare: FakeCloudflare;
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  reset(): void;
}

/** A TXT value as DoH answers it: quoted, long ones split in 255-character strings. */
function quoted(value: string): string {
  const chunks = value.match(/.{1,255}/g) ?? [""];
  return chunks.map((chunk) => `"${chunk.replace(/"/g, '\\"')}"`).join(" ");
}

export function createFakeDns(): FakeDns {
  const zone = new Map<string, string[]>();
  const keyOf = (name: string, type: RecordType) => `${name.toLowerCase()} ${type}`;
  const fake: FakeDns = {
    set(name, type, records) {
      zone.set(keyOf(name, type), [...records]);
    },
    add(name, type, record) {
      zone.set(keyOf(name, type), [...(zone.get(keyOf(name, type)) ?? []), record]);
    },
    remove(name, type) {
      zone.delete(keyOf(name, type));
    },
    failing: new Set(),
    unreachable: false,
    asked: [],
    hosts: new Set(),
    cloudflare: createFakeCloudflare((name, value) => {
      fake.add(name, "TXT", value);
    }),
    fetch(input, init) {
      const url = new URL(input);
      fake.hosts.add(url.host);
      if (fake.unreachable) return Promise.reject(new TypeError("fetch failed"));
      if (url.host === "api.cloudflare.com") return fake.cloudflare.handle(url, init);
      const name = url.searchParams.get("name") ?? "";
      const type = url.searchParams.get("type") as RecordType;
      fake.asked.push(`${name} ${type}`);
      if (fake.failing.has(name)) return Promise.resolve(Response.json({ Status: 2 }));
      const records = zone.get(keyOf(name, type));
      const exists = [...zone.keys()].some((key) => key.startsWith(`${name.toLowerCase()} `));
      if (records === undefined || records.length === 0)
        return Promise.resolve(Response.json({ Status: exists ? 0 : 3 }));
      return Promise.resolve(
        Response.json({
          Status: 0,
          Answer: records.map((record) => ({
            name: `${name}.`,
            type: TYPES[type],
            data: type === "TXT" ? quoted(record) : record,
          })),
        }),
      );
    },
    reset() {
      zone.clear();
      fake.failing.clear();
      fake.unreachable = false;
      fake.asked.length = 0;
      fake.hosts.clear();
      fake.cloudflare.reset();
    },
  };
  return fake;
}

/** NordSpam answering, as its test entries show, with `listed` on it (CR-252). */
export function nordspamAnswers(dns: FakeDns, ...listed: string[]): void {
  for (const name of ["test", ...listed]) dns.set(`${name}.dbl.nordspam.com`, "A", ["127.0.0.2"]);
}

/** A domain set up as Google Workspace asks: MX, SPF, DKIM (selector `google`) and DMARC. */
export function passingGoogleDomain(dns: FakeDns, domain: string): void {
  dns.set(domain, "MX", ["1 smtp.google.com."]);
  dns.set(domain, "TXT", ["v=spf1 include:_spf.google.com ~all", "google-site-verification=fake"]);
  dns.set(`google._domainkey.${domain}`, "TXT", [
    "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAfake",
  ]);
  dns.set(`_dmarc.${domain}`, "TXT", ["v=DMARC1; p=none; rua=mailto:dmarc@" + domain]);
}
