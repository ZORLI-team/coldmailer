/**
 * The daily cap a mailbox climbs to (AC-F021-2): RAMP_START_PER_DAY on its
 * first sending day, RAMP_STEP_PER_DAY more on each further day it had slots
 * on (a pause does not climb it, CR-139), never above the warmed cap; and the
 * random gap between two sends. Pure functions.
 */
import { MS_PER_DAY, MS_PER_SECOND } from "@ce/core/time";
import type { PacingPolicy } from "./policy.ts";
import type { PacingState, RampDays } from "./state.ts";

/** The UTC day a time falls on, counted from the epoch. */
export function dayOf(time: number): number {
  return Math.floor(time / MS_PER_DAY);
}

/** The cap of the ramp's day `rampDay` (0 is the first day). */
export function dailyCapOn(rampDay: number, policy: PacingPolicy): number {
  const ramped = policy.rampStartPerDay + policy.rampStepPerDay * Math.max(rampDay, 0);
  return Math.min(ramped, policy.dailyCap);
}

export type RampState = Pick<PacingState, "rampStartedAt" | "rampDays">;

/** Which ramp day `day` is: its count among the days with slots (a state kept before CR-139 counts calendar days). */
export function rampDayOf(state: RampState, day: number): number {
  if (state.rampDays !== null)
    return day > state.rampDays.lastDay ? state.rampDays.used : state.rampDays.used - 1;
  return state.rampStartedAt === null ? 0 : day - dayOf(state.rampStartedAt);
}

/** The ramp's days once a slot is placed on `day`. */
export function rampAfter(state: RampState, day: number): RampDays {
  const lastDay = Math.max(day, state.rampDays?.lastDay ?? day);
  return { used: rampDayOf(state, lastDay) + 1, lastDay };
}

/**
 * The ramp's days with a slot at `at`, as they stand at `now`: a slot on a
 * later day counts that day only once it comes due, or today would already
 * send at tomorrow's cap (CR-220).
 */
export function rampAsOf(state: RampState, at: number, now: number): RampDays | null {
  return dayOf(at) > dayOf(now) ? state.rampDays : rampAfter(state, dayOf(at));
}

/** The cap that applies to a slot at `time`. */
export function capAt(state: RampState, time: number, policy: PacingPolicy): number {
  return dailyCapOn(rampDayOf(state, dayOf(time)), policy);
}

/** A random gap in [min, max] seconds, in ms; `random` answers a number in [0, 1). */
export function spacingMs(policy: PacingPolicy, random: () => number): number {
  const span = policy.spacingMaxSeconds - policy.spacingMinSeconds;
  const seconds = policy.spacingMinSeconds + Math.min(Math.floor(random() * (span + 1)), span);
  return seconds * MS_PER_SECOND;
}
