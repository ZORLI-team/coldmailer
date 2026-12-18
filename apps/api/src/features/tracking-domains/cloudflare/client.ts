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
import { z } from "zod";
import { cloudflareApi } from "../../../platform/cloudflare/api.ts";
import type { Fetcher } from "../../domains/dns/doh.ts";
import { TRACKING_DOMAIN_ERRORS } from "../errors.ts";
import type { HostnameState } from "../model.ts";

export { CLOUDFLARE_API } from "../../../platform/cloudflare/api.ts";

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
  const zonePath = `/zones/${encodeURIComponent(options.zoneId)}`;
  const { call, resultOf } = cloudflareApi({
    ...options,
    errors: {
      refused: TRACKING_DOMAIN_ERRORS.cloudflareRefused,
      unavailable: TRACKING_DOMAIN_ERRORS.cloudflareUnavailable,
    },
  });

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
