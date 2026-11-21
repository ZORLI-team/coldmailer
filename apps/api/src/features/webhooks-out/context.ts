/**
 * What webhook operations run with: the event runtime (database, clock,
 * ids), the vault holding each endpoint's signing secret, a logger and the
 * `fetch` deliveries are posted with. A change names who made it, for the
 * audit log and the events.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import type { Vault } from "../../platform/vault/index.ts";
import type { Fetcher } from "../domains/dns/doh.ts";

export interface WebhookContext {
  readonly runtime: EventRuntime;
  readonly vault: Vault;
  readonly logger: Logger;
  readonly fetch: Fetcher;
}

/** Who changes what, in which workspace. */
export interface Change {
  readonly actor: string;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: Id<"cor">;
}
