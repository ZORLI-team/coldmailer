/**
 * The few Cloudflare API calls DNS writes need (AC-F022-4), with the
 * workspace's own API token: list zones (to test the token and to find the
 * domain's zone), list a name's TXT records, and create a TXT record. Every
 * answer is parsed with zod. 401 and 403, or `success: false`, are
 * `domain.cloudflare_refused`; no answer within DNS_LOOKUP_TIMEOUT_SECONDS,
 * a 5xx or an unreadable answer is `domain.cloudflare_unavailable`.
 */
import { z } from "zod";
import { cloudflareApi } from "../../../platform/cloudflare/api.ts";
import type { Fetcher } from "../dns/doh.ts";
import { DOMAIN_ERRORS } from "../errors.ts";

export { CLOUDFLARE_API } from "../../../platform/cloudflare/api.ts";

/** `ttl: 1` is Cloudflare's "automatic". */
const AUTOMATIC_TTL = 1;

const zones = z.array(z.object({ id: z.string().min(1), name: z.string() }));
const records = z.array(z.object({ id: z.string(), content: z.string() }));

export interface CloudflareDns {
  /** Whether the token may list zones (it is active and has zone access). */
  verify(): Promise<void>;
  /** The zone holding `domain` (itself or a parent), or null. */
  findZone(domain: string): Promise<{ id: string; name: string } | null>;
  txtRecords(zoneId: string, name: string): Promise<string[]>;
  createTxt(zoneId: string, name: string, content: string): Promise<void>;
}

/** A TXT value as Cloudflare stores it: quoted, which DNS clients unquote. */
export function unquoted(content: string): string {
  return content.replace(/^"(.*)"$/s, "$1").replace(/"\s*"/g, "");
}

export function cloudflareDns(options: { fetch: Fetcher; token: string }): CloudflareDns {
  const { call, resultOf } = cloudflareApi({
    ...options,
    errors: {
      refused: DOMAIN_ERRORS.cloudflareRefused,
      unavailable: DOMAIN_ERRORS.cloudflareUnavailable,
    },
  });

  return {
    async verify() {
      resultOf(zones, await call("/zones?per_page=5"));
    },
    async findZone(domain) {
      const labels = domain.split(".");
      for (let start = 0; start < labels.length - 1; start += 1) {
        const name = labels.slice(start).join(".");
        const found = resultOf(zones, await call(`/zones?name=${encodeURIComponent(name)}`));
        const zone = found.find((each) => each.name === name);
        if (zone !== undefined) return zone;
      }
      return null;
    },
    async txtRecords(zoneId, name) {
      const query = `type=TXT&name=${encodeURIComponent(name)}`;
      const found = resultOf(
        records,
        await call(`/zones/${encodeURIComponent(zoneId)}/dns_records?${query}`),
      );
      return found.map((record) => unquoted(record.content));
    },
    async createTxt(zoneId, name, content) {
      await call(`/zones/${encodeURIComponent(zoneId)}/dns_records`, {
        method: "POST",
        body: JSON.stringify({ type: "TXT", name, content: `"${content}"`, ttl: AUTOMATIC_TTL }),
      });
    },
  };
}
