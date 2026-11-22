/**
 * What the sending domain operations run with: the event runtime (database,
 * clock, ids, dispatch), the vault holding a workspace's Cloudflare DNS
 * token, a logger, the DNS resolver, and the `fetch` the Cloudflare API is
 * called with. A change names who made it, for the audit log and the events.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import type { Vault } from "../../platform/vault/index.ts";
import type { Fetcher } from "./dns/doh.ts";
import type { DnsResolver } from "./dns/resolver.ts";

export interface DomainsContext {
  readonly runtime: EventRuntime;
  readonly vault: Vault;
  readonly logger: Logger;
  readonly resolver: DnsResolver;
  readonly fetch: Fetcher;
}

export interface Change {
  /** A BuildBase user id, or `system` for the daily recheck. */
  readonly actor: string;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: Id<"cor">;
  readonly causationId?: Id<"evt"> | null;
}
