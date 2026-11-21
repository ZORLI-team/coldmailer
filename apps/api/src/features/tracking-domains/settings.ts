/**
 * The instance's Cloudflare for SaaS setup for tracking domains (F-010
 * registry), the instance section `tracking_domains`: the zone whose custom
 * hostnames carry the workspaces' tracking domains (its id and name), the
 * CNAME target customers point their hostname at (the zone's fallback
 * origin), and the Cloudflare API address. The API token is a secret, kept
 * in the instance vault (`./cloudflare/setup.ts`). D-024: entered in
 * settings, never an environment variable.
 *
 * The API address is Cloudflare's, or one on this machine (`http://localhost`
 * or `http://127.0.0.1`, for `pnpm dev` and the browser checks), so the
 * token is never sent anywhere else.
 */
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  createSettings,
  defineSettingsSection,
  type SettingsCache,
} from "../../platform/settings/index.ts";
import { CLOUDFLARE_API } from "./cloudflare/client.ts";
import { normalizeHostname } from "./model.ts";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export const TRACKING_SECTION = "tracking_domains";

function allowedApi(value: string): boolean {
  if (value === CLOUDFLARE_API) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  } catch {
    // Not a URL: refused by the refinement below.
    return false;
  }
}

const hostname = z
  .string()
  .max(253)
  .refine((value) => normalizeHostname(value) === value, "a lower-case hostname")
  .nullable();

export const trackingDomainsSection = defineSettingsSection({
  key: TRACKING_SECTION,
  scope: "instance",
  description:
    "The Cloudflare for SaaS zone whose custom hostnames carry the workspaces' tracking domains, and the CNAME target they point at.",
  schema: z.strictObject({
    zoneId: z
      .string()
      .regex(/^[A-Za-z0-9-]{1,64}$/)
      .nullable(),
    zoneName: hostname,
    cnameTarget: hostname,
    apiUrl: z.string().max(2048).refine(allowedApi, `${CLOUDFLARE_API}, or http on localhost`),
  }),
  defaults: { zoneId: null, zoneName: null, cnameTarget: null, apiUrl: CLOUDFLARE_API },
});

export type TrackingSetup = z.output<typeof trackingDomainsSection.schema>;

/** The setup when the zone is named and its CNAME target known; else null. */
export interface SaasZone {
  zoneId: string;
  zoneName: string;
  cnameTarget: string;
  apiUrl: string;
}

export function zoneOf(setup: TrackingSetup): SaasZone | null {
  const { zoneId, zoneName, cnameTarget, apiUrl } = setup;
  if (zoneId === null || zoneName === null || cnameTarget === null) return null;
  return { zoneId, zoneName, cnameTarget, apiUrl };
}

/** Reads straight from D1 (no KV), so a changed setup applies at once. */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

export function trackingSettings(
  runtime: EventRuntime,
  logger: Logger,
  cache: SettingsCache = UNCACHED,
) {
  const settings = createSettings({ runtime, cache, logger }).forInstance();
  return {
    setup: () => settings.value(trackingDomainsSection),
    record: () => settings.read(TRACKING_SECTION),
    update: (...args: Parameters<typeof settings.update>) => settings.update(...args),
  };
}
