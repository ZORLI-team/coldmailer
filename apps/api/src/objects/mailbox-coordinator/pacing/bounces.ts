/**
 * The pause limits (AC-F021-3, CR-169), over the last BOUNCE_PAUSE_WINDOW_DAYS
 * and against the sends that left the mailbox in that time:
 *
 * - bounces above BOUNCE_PAUSE_RATE;
 * - emails refused by spam filters or sender rules, at least
 *   REFUSAL_PAUSE_MIN and above REFUSAL_PAUSE_RATE;
 * - emails reported as spam, at least COMPLAINT_PAUSE_MIN and above
 *   COMPLAINT_PAUSE_RATE.
 *
 * Passing one pauses the mailbox. The minimums keep one strict filter, or one
 * report, from stopping a mailbox that sends little. The window starts no
 * earlier than the moment a person last resumed the mailbox, so a resume is a
 * fresh start. Pure functions over the pacing state; the coordinator stores
 * the result and commits `mailbox.paused`.
 */
import {
  BOUNCE_PAUSE_WINDOW_DAYS,
  COMPLAINT_PAUSE_MIN,
  COMPLAINT_PAUSE_RATE,
  REFUSAL_PAUSE_MIN,
  REFUSAL_PAUSE_RATE,
} from "@ce/core/constants";
import type { PacingPolicy } from "./policy.ts";
import type { ProblemKind } from "./requests.ts";
import { MS_PER_DAY, pruned } from "./slots.ts";
import type { PacingState, PauseReason } from "./state.ts";

export interface BounceWindow {
  /** Sends whose slot time has come, in the window. */
  readonly sent: number;
  readonly bounced: number;
  /** bounced / sent, or 0 before any send. */
  readonly rate: number;
}

/** The state's list, and the pause, that each kind of problem has. */
const LIMITS = Object.freeze({
  bounce: { list: "bounces", reason: "bounce_rate" },
  refusal: { list: "refusals", reason: "refusal_rate" },
  complaint: { list: "complaints", reason: "complaint_rate" },
} as const satisfies Record<ProblemKind, { list: keyof PacingState; reason: PauseReason }>);

export function problemWindow(state: PacingState, kind: ProblemKind, now: number): BounceWindow {
  const from = Math.max(now - BOUNCE_PAUSE_WINDOW_DAYS * MS_PER_DAY, state.windowStartsAt ?? 0);
  const sent = state.slots.filter((slot) => slot.at >= from && slot.at <= now).length;
  const sentAt = new Map(state.slots.map((slot) => [slot.key, slot.at]));
  // A late report of a send from before the window (or before a resume) does not count.
  const bounced = state[LIMITS[kind].list].filter(
    (problem) =>
      problem.at >= from && problem.at <= now && (sentAt.get(problem.key) ?? from) >= from,
  ).length;
  return { sent, bounced, rate: sent === 0 ? 0 : bounced / sent };
}

export function bounceWindow(state: PacingState, now: number): BounceWindow {
  return problemWindow(state, "bounce", now);
}

/** True when the window's rate is above the policy's pause rate. */
export function overBounceRate(window: BounceWindow, policy: PacingPolicy): boolean {
  return window.sent > 0 && window.rate > policy.bouncePauseRate;
}

function overLimit(kind: ProblemKind, window: BounceWindow, policy: PacingPolicy): boolean {
  if (kind === "bounce") return overBounceRate(window, policy);
  const [least, rate] =
    kind === "refusal"
      ? [REFUSAL_PAUSE_MIN, REFUSAL_PAUSE_RATE]
      : [COMPLAINT_PAUSE_MIN, COMPLAINT_PAUSE_RATE];
  return window.sent > 0 && window.bounced >= least && window.rate > rate;
}

export interface Recorded {
  readonly state: PacingState;
  /** Why the mailbox must pause now, or null. */
  readonly pause: PauseReason | null;
  readonly window: BounceWindow;
}

/**
 * Records a problem with the send `key` (once: the same key and kind again
 * changes nothing) and says whether the mailbox must pause now. A limit
 * passed while a person's pause holds takes that pause over.
 */
export function recordProblem(
  state: PacingState,
  kind: ProblemKind,
  key: string,
  policy: PacingPolicy,
  now: number,
): Recorded {
  const { list, reason } = LIMITS[kind];
  const current = pruned(state, now);
  const known = current[list].some((problem) => problem.key === key);
  const next: PacingState = known
    ? current
    : { ...current, [list]: [...current[list], { key, at: now }] };
  const window = problemWindow(next, kind, now);
  const open = next.pausedAt === null || next.pausedFor === "manual";
  if (known || !open || !overLimit(kind, window, policy))
    return { state: next, pause: null, window };
  return { state: { ...next, pausedAt: now, pausedFor: reason }, pause: reason, window };
}

/** A person pauses the mailbox (CR-168); one already paused is left as it is. */
export function pause(state: PacingState, now: number): { state: PacingState; paused: boolean } {
  if (state.pausedAt !== null) return { state, paused: false };
  return { state: { ...state, pausedAt: now, pausedFor: "manual" }, paused: true };
}

/**
 * A person resumed the mailbox: sends may go, and every window starts over,
 * except after a person's own pause, which must not clear what was counted.
 */
export function resume(state: PacingState, now: number): { state: PacingState; resumed: boolean } {
  if (state.pausedAt === null) return { state, resumed: false };
  const windowStartsAt = state.pausedFor === "manual" ? state.windowStartsAt : now;
  return { state: { ...state, pausedAt: null, pausedFor: null, windowStartsAt }, resumed: true };
}
