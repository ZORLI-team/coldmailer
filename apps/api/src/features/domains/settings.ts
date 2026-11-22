/**
 * The settings sections of sending domains (F-010 registry):
 *
 * - `sending_domains` (workspace): the workspace's main domain, which is
 *   blocked for cold campaigns (AC-F022-3); null until an admin names it;
 * - `dns_resolver` (instance): the DNS-over-HTTPS JSON endpoint the checks
 *   ask, Cloudflare's by default (D-024: chosen in settings, no variable).
 *   It must be https, except on this machine (`http://localhost` or
 *   `http://127.0.0.1`, for `pnpm dev` and the browser checks).
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  createSettings,
  defineSettingsSection,
  type SettingsCache,
} from "../../platform/settings/index.ts";
import { DEFAULT_DOH_URL } from "./dns/doh.ts";
import { normalizeDomain } from "./model.ts";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const mainDomain = z
  .string()
  .max(253)
  .transform((value, context) => {
    const domain = normalizeDomain(value);
    if (domain === null) {
      context.addIssue({ code: "custom", message: "a domain such as brightside.com" });
      return z.NEVER;
    }
    return domain;
  })
  .nullable();

export const sendingDomainsSection = defineSettingsSection({
  key: "sending_domains",
  scope: "workspace",
  description:
    "The workspace's main domain, which is never used for cold campaigns so everyday email stays safe.",
  schema: z.strictObject({ mainDomain }),
  defaults: { mainDomain: null },
});

function allowedResolver(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  } catch {
    // Not a URL: refused by the refinement below.
    return false;
  }
}

export const dnsResolverSection = defineSettingsSection({
  key: "dns_resolver",
  scope: "instance",
  description:
    "The DNS-over-HTTPS (JSON) endpoint the sending domain checks ask, such as https://cloudflare-dns.com/dns-query.",
  schema: z.strictObject({
    url: z.string().max(2048).refine(allowedResolver, "an https URL (http only on localhost)"),
  }),
  defaults: { url: DEFAULT_DOH_URL },
});

/** Reads straight from D1 (no KV), so a changed main domain or resolver applies at once. */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

export function domainSettings(runtime: EventRuntime, logger: Logger) {
  const settings = createSettings({ runtime, cache: UNCACHED, logger });
  return {
    mainDomain: async (workspaceId: Id<"ws">) =>
      (await settings.forWorkspace(workspaceId).value(sendingDomainsSection)).mainDomain,
    resolverUrl: async () => (await settings.forInstance().value(dnsResolverSection)).url,
  };
}
