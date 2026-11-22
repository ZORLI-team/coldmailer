/**
 * What contact finding runs with outside a request: the workspace's
 * settings read straight from D1 (a changed `contact_finding` section
 * applies at once), the workspace's vault when MASTER_KEY is there (else no
 * outside provider runs), and the instance's DNS-over-HTTPS resolver (the
 * `dns_resolver` setting the sending domain checks use) reached through
 * `contactsFetch`.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import { createSettings, type SettingsCache } from "../../platform/settings/index.ts";
import { createVault } from "../../platform/vault/index.ts";
import { domainSettings, type DnsResolver } from "../domains/index.ts";
import { dohResolver } from "../domains/dns/doh.ts";
import { contactsFetch } from "./providers/network.ts";
import type { ContactAccount } from "./providers/providers.ts";

/** Reads straight from D1 (no KV). */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

export function contactAccountOf(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  masterKey: string | undefined,
): ContactAccount {
  const settings = createSettings({ runtime, cache: UNCACHED, logger }).forWorkspace(workspaceId);
  const vault =
    masterKey === undefined || masterKey === ""
      ? null
      : createVault({
          db: runtime.db,
          env: { MASTER_KEY: masterKey },
          now: runtime.now,
        }).forWorkspace(workspaceId);
  return { settings, vault };
}

/** The instance's DNS-over-HTTPS resolver, through the contacts `fetch`. */
export async function contactsResolver(
  runtime: EventRuntime,
  logger: Logger,
): Promise<DnsResolver> {
  const url = await domainSettings(runtime, logger).resolverUrl();
  return dohResolver({ url, fetch: (input, init) => contactsFetch(input, init) });
}
