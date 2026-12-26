/**
 * The catch-up sync (AC-F021-4, docs/REFERENCE.md Mailbox sync): every
 * mailbox's coordinator wakes every CATCHUP_SYNC_MINUTES, whether or not the
 * provider pushes, and runs the catch-up syncs registered here, one at a time
 * inside the coordinator (all sync for a mailbox runs through it). Reading
 * the provider and storing what came is the inbound sync's (T-031), which
 * defines its sync with `catchUpSyncs.define(sync)`. A sync that polls (Gmail
 * without push every GMAIL_POLL_SECONDS, IMAP every IMAP_POLL_SECONDS) asks
 * for its next run sooner with `request.runAgainBy(at)`; the coordinator's
 * `syncNow` runs the same syncs at once (a push, a connect).
 *
 * A catch-up never runs for a coordinator that is stopped or whose mailbox
 * needs reconnecting; it is due again as soon as the mailbox is reconnected.
 */
import { CATCHUP_SYNC_MINUTES } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import type { EventRuntime } from "../../../events/runtime.ts";
import type { PacingState } from "./state.ts";

export const CATCH_UP_INTERVAL_MS = CATCHUP_SYNC_MINUTES * MS_PER_MINUTE;

/**
 * A valid access token for an OAuth mailbox, as the coordinator's `accessToken`
 * answers it; `rejected` says the provider just refused the last one (a 401).
 */
export type CatchUpAccessToken = (options?: {
  readonly rejected?: boolean;
}) => Promise<
  | { readonly ok: true; readonly accessToken: string; readonly expiresAt: number }
  | { readonly ok: false; readonly reason: string }
>;

export interface CatchUpRequest {
  readonly mailboxId: Id<"mbx">;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: string;
  /** The event that asked for the run (a push, a connect), or null for a scheduled one. */
  readonly causationId: Id<"evt"> | null;
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  /** The mailbox's access token (OAuth mailboxes; `not_tracked` for SMTP and IMAP). */
  readonly accessToken: CatchUpAccessToken;
  /** Asks for the next run no later than `at` (a poll), sooner than the next catch-up. */
  runAgainBy(at: number): void;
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
 * Runs every registered sync once, in turn, and answers the earliest time
 * one asked to run again by, or null. A sync that fails is logged by code and
 * kind and tried again at the next catch-up; it does not keep the others
 * from running.
 */
export async function runCatchUpSyncs(
  request: Omit<CatchUpRequest, "runAgainBy">,
  syncs: CatchUpSyncs = catchUpSyncs,
): Promise<number | null> {
  let next: number | null = null;
  const runAgainBy = (at: number) => {
    next = next === null ? at : Math.min(next, at);
  };
  for (const sync of syncs.list()) {
    try {
      await sync.run({ ...request, runAgainBy });
    } catch (error) {
      const { code, kind } = toAppError(error);
      request.logger.warn("catch-up sync failed; it runs again at the next catch-up", {
        sync: sync.name,
        code,
        kind,
      });
    }
  }
  return next;
}

/**
 * The catch-up ran at `now`: the next is due CATCHUP_SYNC_MINUTES later, or
 * at `runAgainBy` when a sync asked for it sooner (never before now).
 */
export function caughtUp(
  state: PacingState,
  now: number,
  runAgainBy: number | null = null,
): PacingState {
  const regular = now + CATCH_UP_INTERVAL_MS;
  const catchUpAt = runAgainBy === null ? regular : Math.min(regular, Math.max(runAgainBy, now));
  return { ...state, catchUpAt, lastCatchUpAt: now };
}
