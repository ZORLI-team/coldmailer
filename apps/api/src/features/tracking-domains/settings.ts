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
import { isLocalHost } from "@ce/core/deployment";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  createSettings,
  defineSettingsSection,
  type SettingsCache,
  uncachedSettings,
} from "../../platform/settings/index.ts";
import { CLOUDFLARE_API } from "./cloudflare/client.ts";
import { normalizeHostname } from "./model.ts";

export const TRACKING_SECTION = "tracking_domains";

function allowedApi(value: string): boolean {
  if (value === CLOUDFLARE_API) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" && isLocalHost(url.hostname);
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

export function trackingSettings(
  runtime: EventRuntime,
  logger: Logger,
  cache: SettingsCache = uncachedSettings,
) {
  const settings = createSettings({ runtime, cache, logger }).forInstance();
  return {
    setup: () => settings.value(trackingDomainsSection),
    record: () => settings.read(TRACKING_SECTION),
    update: (...args: Parameters<typeof settings.update>) => settings.update(...args),
  };
}
