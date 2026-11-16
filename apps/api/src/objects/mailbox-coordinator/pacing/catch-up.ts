/**
 * The catch-up sync (AC-F021-4, docs/REFERENCE.md Mailbox sync): every
 * mailbox's coordinator wakes every CATCHUP_SYNC_MINUTES, whether or not the
 * provider pushes, and runs the catch-up syncs registered here, one at a time
 * inside the coordinator (all sync for a mailbox runs through it). Reading
 * the provider and storing what came is the inbound sync's (T-031), which
 * defines its sync with `catchUpSyncs.define(sync)`; until then a catch-up
 * only keeps its schedule.
 *
 * A catch-up never runs for a coordinator that is stopped or whose mailbox
 * needs reconnecting; it is due again as soon as the mailbox is reconnected.
 */
import { CATCHUP_SYNC_MINUTES } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../../events/runtime.ts";
import type { PacingState } from "./state.ts";

const MS_PER_MINUTE = 60_000;

export const CATCH_UP_INTERVAL_MS = CATCHUP_SYNC_MINUTES * MS_PER_MINUTE;

/** A valid access token for an OAuth mailbox, as the coordinator's `accessToken` answers it. */
export type CatchUpAccessToken = () => Promise<
  | { readonly ok: true; readonly accessToken: string; readonly expiresAt: number }
  | { readonly ok: false; readonly reason: string }
>;

export interface CatchUpRequest {
  readonly mailboxId: Id<"mbx">;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: string;
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  /** The mailbox's access token (OAuth mailboxes; `not_tracked` for SMTP and IMAP). */
  readonly accessToken: CatchUpAccessToken;
}

export interface CatchUpSync {
  /** Stable name, such as `inbound`. */
  readonly name: string;
  run(request: CatchUpRequest): Promise<void>;
}

export interface CatchUpSyncs {
  /** Adds a sync; answers a function that removes it again. */
  define(sync: CatchUpSync): () => void;
  list(): readonly CatchUpSync[];
}

export function createCatchUpSyncs(): CatchUpSyncs {
  const byName = new Map<string, CatchUpSync>();
  return Object.freeze({
    define(sync: CatchUpSync) {
      byName.set(sync.name, sync);
      return () => {
        if (byName.get(sync.name) === sync) byName.delete(sync.name);
      };
    },
    list: () => [...byName.values()],
  });
}

/** The catch-up syncs every coordinator runs. The inbound sync (T-031) adds its own. */
export const catchUpSyncs = createCatchUpSyncs();

/** Starts the schedule of a mailbox the coordinator did not wake for yet. */
export function withCatchUp(state: PacingState, now: number): PacingState {
  if (state.stopped || state.catchUpAt !== null) return state;
  return { ...state, catchUpAt: now + CATCH_UP_INTERVAL_MS };
}

/** True when the catch-up is due at `now`. */
export function isCatchUpDue(state: PacingState | null, now: number): boolean {
  return state !== null && !state.stopped && state.catchUpAt !== null && state.catchUpAt <= now;
}

/**
 * Runs every registered sync once, in turn. A sync that fails is logged by
 * code and kind and tried again at the next catch-up; it does not keep the
 * others from running.
 */
export async function runCatchUpSyncs(
  request: CatchUpRequest,
  syncs: CatchUpSyncs = catchUpSyncs,
): Promise<void> {
  for (const sync of syncs.list()) {
    try {
      await sync.run(request);
    } catch (error) {
      const { code, kind } = toAppError(error);
      request.logger.warn("catch-up sync failed; it runs again at the next catch-up", {
        sync: sync.name,
        code,
        kind,
      });
    }
  }
}

/** The catch-up ran at `now`: the next is due CATCHUP_SYNC_MINUTES later. */
export function caughtUp(state: PacingState, now: number): PacingState {
  return { ...state, catchUpAt: now + CATCH_UP_INTERVAL_MS, lastCatchUpAt: now };
}
