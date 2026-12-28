/**
 * DNS-over-HTTPS with the JSON API that Cloudflare's resolver (the default,
 * `https://cloudflare-dns.com/dns-query`) and Google's answer: `GET
 * <url>?name=<name>&type=<type>` with `accept: application/dns-json`. Every
 * answer is parsed with zod; an unreachable, slow (DNS_LOOKUP_TIMEOUT_SECONDS)
 * or unreadable answer, or a DNS error other than NXDOMAIN, is `failed`.
 */
import { DNS_LOOKUP_TIMEOUT_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import type { DnsAnswer, DnsRecordType, DnsResolver } from "./resolver.ts";

export const DEFAULT_DOH_URL = "https://cloudflare-dns.com/dns-query";

/** DNS response codes (RFC 1035) and record type numbers. */
const NOERROR = 0;
const NXDOMAIN = 3;
const TYPE_NUMBERS: Readonly<Record<DnsRecordType, number>> = { A: 1, MX: 15, TXT: 16 };

const answerSchema = z.object({
  Status: z.number().int(),
  Answer: z
    .array(z.object({ name: z.string(), type: z.number().int(), data: z.string() }))
    .optional(),
});

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * A TXT record's text: DoH answers it as one or more quoted strings
 * (`"v=spf1 " "-all"`), which DNS joins without spaces.
 */
export function txtText(data: string): string {
  const chunks = [...data.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) =>
    (match[1] ?? "").replace(/\\(.)/g, "$1"),
  );
  return chunks.length === 0 ? data.trim() : chunks.join("");
}

export function dohResolver(options: { url: string; fetch: Fetcher }): DnsResolver {
  return {
    async lookup(name: string, type: DnsRecordType): Promise<DnsAnswer> {
      const url = new URL(options.url);
      url.searchParams.set("name", name);
      url.searchParams.set("type", type);
      try {
        const response = await options.fetch(url.toString(), {
          headers: { accept: "application/dns-json" },
          signal: AbortSignal.timeout(DNS_LOOKUP_TIMEOUT_SECONDS * MS_PER_SECOND),
        });
        if (!response.ok) return { status: "failed" };
        const parsed = answerSchema.safeParse(await response.json());
        if (!parsed.success) return { status: "failed" };
        const { Status, Answer = [] } = parsed.data;
        if (Status === NXDOMAIN) return { status: "ok", records: [] };
        if (Status !== NOERROR) return { status: "failed" };
        const records = Answer.filter((record) => record.type === TYPE_NUMBERS[type]).map(
          (record) => (type === "TXT" ? txtText(record.data) : record.data.trim()),
        );
        return { status: "ok", records };
      } catch {
        // Unreachable, timed out or not JSON: nothing is known about the name.
        return { status: "failed" };
      }
    },
  };
}
