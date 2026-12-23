/**
 * What booking operations run with: the event runtime (database, clock,
 * ids), the vault holding each connection's secrets, a logger, and the
 * `fetch` Calendly is called with, which the Workers tests replace.
 */
import type { CalendlyFetch } from "@ce/adapters/scheduling";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { workerSecretsOf, type WorkerBindings } from "../../config/index.ts";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import { createVault, type Vault } from "../../platform/vault/index.ts";

export interface BookingContext {
  readonly runtime: EventRuntime;
  readonly vault: Vault;
  readonly logger: Logger;
  readonly fetch: CalendlyFetch;
}

/** Who changes what, in which workspace. */
export interface Change {
  readonly actor: string;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: Id<"cor">;
}

export interface BookingOverrides {
  readonly fetch: CalendlyFetch;
  readonly now: () => number;
}

let overrides: BookingOverrides = { fetch: (input, init) => fetch(input, init), now: Date.now };

/** Replaces the clock and Calendly's `fetch`; answers the previous ones. Tests only. */
export function setBookingOverrides(next: BookingOverrides): BookingOverrides {
  const previous = overrides;
  overrides = next;
  return previous;
}

export function bookingContextFor(env: WorkerBindings, logger: Logger): BookingContext {
  const runtime = createEventRuntime(env, { now: () => overrides.now() });
  const { MASTER_KEY } = workerSecretsOf(env);
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now }),
    logger,
    fetch: (input: string, init: RequestInit) => overrides.fetch(input, init),
  });
}
