/**
 * What the inbound sync runs with inside a mailbox's coordinator: the
 * Worker's R2 bucket, the vault (for SMTP and IMAP passwords) under
 * MASTER_KEY, the mail network the send interface uses (the fakes in
 * tests), and the outreach directory. The catch-up sync `inbound` is what
 * the coordinators run (registered in `src/events/handlers/index.ts`).
 */
import type { WorkerBindings } from "../../config/env.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { CatchUpSync } from "../../objects/mailbox-coordinator/pacing/catch-up.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { createVault } from "../../platform/vault/index.ts";
import { mailNetwork } from "../send/network.ts";
import { outreachDirectory } from "./directory.ts";
import type { SyncDeps } from "./sync.ts";

export const INBOUND_SYNC = "inbound";

type SyncBindings = Pick<WorkerBindings, "BLOBS"> & { MASTER_KEY?: string };

async function workerBindings(): Promise<SyncBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

/** The sync's dependencies from the Worker's bindings (and the coordinator's test overrides). */
export async function syncDeps(runtime: EventRuntime): Promise<SyncDeps> {
  const env = await workerBindings();
  const masterKey = coordinatorOverrides().masterKey ?? env.MASTER_KEY;
  return {
    blobs: env.BLOBS,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY: masterKey }, now: runtime.now }),
    network: mailNetwork(),
    directory: outreachDirectory,
  };
}

/** The inbound sync as a catch-up sync of every mailbox's coordinator. */
export function inboundSync(
  deps: (runtime: EventRuntime) => Promise<SyncDeps> = syncDeps,
): CatchUpSync {
  return Object.freeze({
    name: INBOUND_SYNC,
    async run(request) {
      // Loaded on first use: the event runtime imports the handler registry,
      // which registers this sync, so a static import would be circular.
      const { syncMailbox } = await import("./sync.ts");
      await syncMailbox(request, await deps(request.runtime));
    },
  } satisfies CatchUpSync);
}
