/**
 * The bounce pause (AC-F021-3): a mailbox whose bounces, over the last
 * BOUNCE_PAUSE_WINDOW_DAYS, are more than BOUNCE_PAUSE_RATE of the sends that
 * left it in that time is paused. The window starts no earlier than the
 * moment a person last lifted a bounce pause, so that resume is a fresh start.
 * A person can pause a mailbox too (CR-168): resuming that keeps the window,
 * so pausing by hand never clears a bad rate, and bounces that pass the limit
 * meanwhile make it a bounce pause, which its owner is told of.
 * Pure functions over the pacing state; the coordinator stores the result
 * and commits `mailbox.paused`.
 */
import { BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import type { PacingPolicy } from "./policy.ts";
import { MS_PER_DAY, pruned } from "./slots.ts";
import { pauseReasonOf, type PacingState } from "./state.ts";

export interface BounceWindow {
  /** Sends whose slot time has come, in the window. */
  readonly sent: number;
  readonly bounced: number;
  /** bounced / sent, or 0 before any send. */
  readonly rate: number;
}

export function bounceWindow(state: PacingState, now: number): BounceWindow {
  const from = Math.max(now - BOUNCE_PAUSE_WINDOW_DAYS * MS_PER_DAY, state.windowStartsAt ?? 0);
  const sent = state.slots.filter((slot) => slot.at >= from && slot.at <= now).length;
  const sentAt = new Map(state.slots.map((slot) => [slot.key, slot.at]));
  // A late bounce of a send from before the window (or before a resume) does not count.
  const bounced = state.bounces.filter(
    (bounce) => bounce.at >= from && bounce.at <= now && (sentAt.get(bounce.key) ?? from) >= from,
  ).length;
  return { sent, bounced, rate: sent === 0 ? 0 : bounced / sent };
}

/** True when the window's rate is above the policy's pause rate. */
export function overBounceRate(window: BounceWindow, policy: PacingPolicy): boolean {
  return window.sent > 0 && window.rate > policy.bouncePauseRate;
}

/**
 * Records the bounce of the send `key` (once: the same key again changes
 * nothing) and says whether the mailbox must pause now.
 */
export function recordBounce(
  state: PacingState,
  key: string,
  policy: PacingPolicy,
  now: number,
): { state: PacingState; pause: boolean; window: BounceWindow } {
  const current = pruned(state, now);
  const known = current.bounces.some((bounce) => bounce.key === key);
  const next = known ? current : { ...current, bounces: [...current.bounces, { key, at: now }] };
  const window = bounceWindow(next, now);
  const pause = !known && pauseReasonOf(next) !== "bounce_rate" && overBounceRate(window, policy);
  const after = pause ? { ...next, pausedAt: now, pausedFor: "bounce_rate" as const } : next;
  return { state: after, pause, window };
}

/** A person pauses the mailbox (CR-168); one already paused is left as it is. */
export function pause(state: PacingState, now: number): { state: PacingState; paused: boolean } {
  if (state.pausedAt !== null) return { state, paused: false };
  return { state: { ...state, pausedAt: now, pausedFor: "manual" }, paused: true };
}

/** A person resumed the mailbox: sends may go; after a bounce pause the window starts over. */
export function resume(state: PacingState, now: number): { state: PacingState; resumed: boolean } {
  if (state.pausedAt === null) return { state, resumed: false };
  const windowStartsAt = pauseReasonOf(state) === "manual" ? state.windowStartsAt : now;
  return { state: { ...state, pausedAt: null, pausedFor: null, windowStartsAt }, resumed: true };
}
