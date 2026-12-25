/**
 * When the coordinator refreshes next (docs/REFERENCE.md, Token lifecycle):
 * TOKEN_REFRESH_SKEW_SECONDS before the access token expires; after a failed
 * refresh, along RETRY_DELAYS_SECONDS (its last delay repeats); never while
 * the owner must reconnect or the coordinator is stopped.
 */
import { RETRY_DELAYS_SECONDS, TOKEN_REFRESH_SKEW_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import type { CoordinatorState } from "./state.ts";

/** True when the access token is inside the skew (or past its expiry) at `now`. */
export function isRefreshDue(state: Pick<CoordinatorState, "expiresAt">, now: number): boolean {
  return now >= state.expiresAt - TOKEN_REFRESH_SKEW_SECONDS * MS_PER_SECOND;
}

/** The delay after `failures` refreshes in a row failed (at least one). */
export function retryDelayMs(failures: number): number {
  const last = RETRY_DELAYS_SECONDS.length - 1;
  const index = Math.min(Math.max(failures, 1) - 1, last);
  return (RETRY_DELAYS_SECONDS[index] ?? RETRY_DELAYS_SECONDS[last] ?? 0) * MS_PER_SECOND;
}

/** The next refresh after a change made at `now`, or null when none is due. */
export function nextRefreshAt(
  state: Pick<CoordinatorState, "expiresAt" | "health" | "failures">,
  now: number,
): number | null {
  if (state.health === "reconnect_needed" || state.health === "stopped") return null;
  if (state.failures > 0) return now + retryDelayMs(state.failures);
  return Math.max(now, state.expiresAt - TOKEN_REFRESH_SKEW_SECONDS * MS_PER_SECOND);
}
