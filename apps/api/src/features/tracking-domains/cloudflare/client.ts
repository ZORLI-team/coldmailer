/**
 * The Cloudflare for SaaS calls tracking domains need (AC-F045-1,
 * AC-F045-3), with the instance's API token: read the zone (to test the
 * token and learn the zone's name), read its fallback origin (the CNAME
 * target), and create, read and delete a custom hostname. Every answer is
 * parsed with zod. 401 and 403, or `success: false`, are
 * `tracking_domain.cloudflare_refused`; no answer within
 * DNS_LOOKUP_TIMEOUT_SECONDS, a 5xx or an unreadable answer is
 * `tracking_domain.cloudflare_unavailable`; a 404 on a read is "none".
 */
import { DNS_LOOKUP_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import type { Fetcher } from "../../domains/dns/doh.ts";
import { TRACKING_DOMAIN_ERRORS } from "../errors.ts";
import type { HostnameState } from "../model.ts";

export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

const MS_PER_SECOND = 1000;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

const envelope = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number().optional() })).optional(),
  result: z.unknown(),
});
const zoneSchema = z.object({ id: z.string().min(1), name: z.string().min(1) });
const fallbackSchema = z.object({ origin: z.string().min(1).optional() }).nullable();
const hostnameSchema = z.object({
  id: z.string().min(1),
  hostname: z.string(),
  status: z.string(),
  ssl: z.object({ status: z.string().optional() }).nullable().optional(),
});

/** A custom hostname as Cloudflare answers it. */
export interface CustomHostname extends HostnameState {
  id: string;
  hostname: string;
}

export interface CloudflareSaas {
  /** The zone, which also tests the token. */
  zone(): Promise<{ id: string; name: string }>;
  /** The zone's fallback origin (the CNAME target), or null when none is set. */
  fallbackOrigin(): Promise<string | null>;
  createHostname(hostname: string): Promise<CustomHostname>;
  /** The custom hostname, or null when Cloudflare no longer has it. */
  hostname(id: string): Promise<CustomHostname | null>;
  /** Deletes the custom hostname; one already gone is fine. */
  deleteHostname(id: string): Promise<void>;
}

function customHostnameOf(value: z.output<typeof hostnameSchema>): CustomHostname {
  return {
    id: value.id,
    hostname: value.hostname,
    status: value.status,
    certificateStatus: value.ssl?.status ?? null,
  };
}

export function cloudflareSaas(options: {
  fetch: Fetcher;
  token: string;
  zoneId: string;
  apiUrl?: string;
}): CloudflareSaas {
  const base = options.apiUrl ?? CLOUDFLARE_API;
  const zonePath = `/zones/${encodeURIComponent(options.zoneId)}`;

  /** The answer's `result`, or null for a 404 when `missingIsNull`. */
  async function call(
    path: string,
    init: RequestInit = {},
    missingIsNull = false,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await options.fetch(`${base}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${options.token}`, "content-type": "application/json" },
        signal: AbortSignal.timeout(DNS_LOOKUP_TIMEOUT_SECONDS * MS_PER_SECOND),
      });
    } catch (error) {
      throw new AppError(TRACKING_DOMAIN_ERRORS.cloudflareUnavailable, { cause: error });
    }
    if (response.status >= HTTP_SERVER_ERROR)
      throw new AppError(TRACKING_DOMAIN_ERRORS.cloudflareUnavailable, {
        details: { status: response.status },
      });
    if (missingIsNull && response.status === HTTP_NOT_FOUND) return null;
    const parsed = envelope.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new AppError(TRACKING_DOMAIN_ERRORS.cloudflareUnavailable);
    if (!response.ok || !parsed.data.success)
      throw new AppError(TRACKING_DOMAIN_ERRORS.cloudflareRefused, {
        details: {
          status: response.status,
          codes: (parsed.data.errors ?? []).flatMap((error) => error.code ?? []),
        },
      });
    return parsed.data.result;
  }

  function resultOf<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new AppError(TRACKING_DOMAIN_ERRORS.cloudflareUnavailable);
    return parsed.data;
  }

  return {
    async zone() {
      const zone = resultOf(zoneSchema, await call(zonePath));
      return { id: zone.id, name: zone.name.toLowerCase() };
    },
    async fallbackOrigin() {
      const found = await call(`${zonePath}/custom_hostnames/fallback_origin`, {}, true);
      return resultOf(fallbackSchema, found)?.origin?.toLowerCase() ?? null;
    },
    async createHostname(hostname) {
      const body = { hostname, ssl: { method: "http", type: "dv" } };
      const created = await call(`${zonePath}/custom_hostnames`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      return customHostnameOf(resultOf(hostnameSchema, created));
    },
    async hostname(id) {
      const found = await call(`${zonePath}/custom_hostnames/${encodeURIComponent(id)}`, {}, true);
      return found === null ? null : customHostnameOf(resultOf(hostnameSchema, found));
    },
    async deleteHostname(id) {
      await call(
        `${zonePath}/custom_hostnames/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        true,
      );
    },
  };
}
