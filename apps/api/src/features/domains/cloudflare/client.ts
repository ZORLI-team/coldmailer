/**
 * The few Cloudflare API calls DNS writes need (AC-F022-4), with the
 * workspace's own API token: list zones (to test the token and to find the
 * domain's zone), list a name's TXT records, and create a TXT record. Every
 * answer is parsed with zod. 401 and 403, or `success: false`, are
 * `domain.cloudflare_refused`; no answer within DNS_LOOKUP_TIMEOUT_SECONDS,
 * a 5xx or an unreadable answer is `domain.cloudflare_unavailable`.
 */
import { DNS_LOOKUP_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import type { Fetcher } from "../dns/doh.ts";
import { DOMAIN_ERRORS } from "../errors.ts";

export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

const MS_PER_SECOND = 1000;
const HTTP_SERVER_ERROR = 500;
/** `ttl: 1` is Cloudflare's "automatic". */
const AUTOMATIC_TTL = 1;

const envelope = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number().optional() })).optional(),
  result: z.unknown(),
});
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
  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    let response: Response;
    try {
      response = await options.fetch(`${CLOUDFLARE_API}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${options.token}`, "content-type": "application/json" },
        signal: AbortSignal.timeout(DNS_LOOKUP_TIMEOUT_SECONDS * MS_PER_SECOND),
      });
    } catch (error) {
      throw new AppError(DOMAIN_ERRORS.cloudflareUnavailable, { cause: error });
    }
    if (response.status >= HTTP_SERVER_ERROR)
      throw new AppError(DOMAIN_ERRORS.cloudflareUnavailable, {
        details: { status: response.status },
      });
    const parsed = envelope.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new AppError(DOMAIN_ERRORS.cloudflareUnavailable);
    if (!response.ok || !parsed.data.success)
      throw new AppError(DOMAIN_ERRORS.cloudflareRefused, {
        details: {
          status: response.status,
          codes: (parsed.data.errors ?? []).flatMap((error) => error.code ?? []),
        },
      });
    return parsed.data.result;
  }

  function resultOf<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new AppError(DOMAIN_ERRORS.cloudflareUnavailable);
    return parsed.data;
  }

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
