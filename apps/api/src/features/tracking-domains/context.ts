/**
 * What the tracking domain operations run with: the event runtime
 * (database, clock, ids), the vault holding the instance's Cloudflare
 * token, a logger, and the `fetch` Cloudflare's API is called with. A change
 * names who made it, for the audit log.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import type { SettingsCache } from "../../platform/settings/index.ts";
import type { Vault } from "../../platform/vault/index.ts";
import type { Fetcher } from "../domains/dns/doh.ts";

export interface TrackingContext {
  readonly runtime: EventRuntime;
  readonly vault: Vault;
  readonly logger: Logger;
  readonly fetch: Fetcher;
  /** The settings cache the host router reads, cleared when the setup changes. */
  readonly settingsCache?: SettingsCache;
}

/** Who acts: a BuildBase user id, or `system` for the scheduled checks. */
export interface Actor {
  readonly actor: string;
  readonly correlationId: Id<"cor">;
}

export interface Change extends Actor {
  readonly workspaceId: Id<"ws">;
}
