/**
 * Whose turn it is on a mailbox (CR-201). A sequence's email asks for a slot
 * with its turn: follow-ups go before first emails, and in each group whoever
 * has waited longest goes first. An email that finds no room today waits in
 * the state's `waiting` list with the time to ask again. One that asks when
 * the room left is needed by emails before it waits too, so the order holds
 * whichever Workflow wakes first. A waiting email that does not come back in
 * time (stopped, paused) loses its place, and takes it again by its turn when
 * it does. Pure functions over the pacing state.
 */
import { MS_PER_SECOND } from "@ce/core/time";
import { opensFrom, Planner } from "./planner.ts";
import type { PacingPolicy } from "./policy.ts";
import { type RampState } from "./ramp.ts";
import type { PacingState, Turn, Waiting } from "./state.ts";

/** Sorts by turn: follow-ups, then who has waited longest; the key settles a tie. */
export function byTurn(left: Waiting, right: Waiting): number {
  if (left.followUp !== right.followUp) return left.followUp ? -1 : 1;
  return left.since - right.since || (left.key < right.key ? -1 : 1);
}

/** The gap the plan leaves between two emails: the middle of the random one. */
export function planGap(policy: PacingPolicy): number {
  return ((policy.spacingMinSeconds + policy.spacingMaxSeconds) / 2) * MS_PER_SECOND;
}

/** Those still expected back: an email more than the longest gap late is gone. */
export function stillWaiting(waiting: readonly Waiting[], now: number, policy: PacingPolicy) {
  return waiting.filter((each) => each.at >= now - policy.spacingMaxSeconds * MS_PER_SECOND);
}

/** When each waiting email should go, in their turns, around the slots taken already. */
export function planned(
  state: Pick<PacingState, "slots" | "waiting"> & RampState,
  policy: PacingPolicy,
  now: number,
): { plan: Planner; waiting: Waiting[] } {
  const plan = new Planner(
    state.slots.map((slot) => slot.at),
    state,
    policy,
  );
  const waiting = [...state.waiting]
    .sort(byTurn)
    .map((each) => ({ ...each, at: plan.place(now, planGap(policy), each) }));
  return { plan, waiting };
}

export type TurnAnswer =
  | { readonly free: true; readonly at: number }
  | { readonly free: false; readonly reason: "daily_cap" | "window"; readonly retryAt: number };

/** The slot of the email `key`, or when to ask again because others go first or no room is left. */
export function takeTurn(
  state: Pick<PacingState, "slots" | "waiting"> & RampState,
  key: string,
  turn: Turn,
  policy: PacingPolicy,
  now: number,
  gap: number,
): TurnAnswer {
  const mine: Waiting = { ...turn, key, at: now };
  const before = state.waiting.filter((each) => each.key !== key && byTurn(each, mine) < 0);
  const taken = new Planner(
    state.slots.map((slot) => slot.at),
    state,
    policy,
  );
  const at = taken.spacedFrom(now, gap);
  const { plan } = planned({ ...state, waiting: before }, policy, now);
  const open = opensFrom(at, turn) === at;
  if (open && plan.hasRoom(at)) return { free: true, at };
  // Never at once: a gap later at the soonest, so a check is not spent on asking again.
  const soonest = now + policy.spacingMinSeconds * MS_PER_SECOND;
  const retryAt = Math.max(soonest, plan.place(now, planGap(policy), turn));
  return { free: false, reason: open ? "daily_cap" : "window", retryAt };
}
