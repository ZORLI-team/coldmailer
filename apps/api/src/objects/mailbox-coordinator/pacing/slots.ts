/**
 * Send slots (AC-F021-2): when the next send from a mailbox may leave. A
 * slot is never earlier than a random gap of SEND_SPACING_MIN_SECONDS to
 * SEND_SPACING_MAX_SECONDS after the mailbox's last slot, and a day (UTC)
 * holds no more slots than its cap: RAMP_START_PER_DAY on the ramp's first
 * day, RAMP_STEP_PER_DAY more each day after, never above the warmed cap.
 * An approved reply takes the next free slot ahead of queued cold sends
 * (CR-049). Pure functions over the pacing state; the coordinator stores the
 * result.
 */
import { BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import type { PacingPolicy } from "./policy.ts";
import type { PacingState, SlotPriority } from "./state.ts";

export const MS_PER_SECOND = 1000;
export const MS_PER_DAY = 86_400_000;

/** The UTC day a time falls on, counted from the epoch. */
export function dayOf(time: number): number {
  return Math.floor(time / MS_PER_DAY);
}

/** The cap of the ramp's day `rampDay` (0 is the first day). */
export function dailyCapOn(rampDay: number, policy: PacingPolicy): number {
  const ramped = policy.rampStartPerDay + policy.rampStepPerDay * Math.max(rampDay, 0);
  return Math.min(ramped, policy.dailyCap);
}

/** The cap of the day `time` falls on, for a mailbox whose ramp started at `rampStartedAt`. */
export function dailyCapAt(
  time: number,
  rampStartedAt: number | null,
  policy: PacingPolicy,
): number {
  return dailyCapOn(dayOf(time) - dayOf(rampStartedAt ?? time), policy);
}

/** A random gap in [min, max] seconds, in ms; `random` answers a number in [0, 1). */
export function spacingMs(policy: PacingPolicy, random: () => number): number {
  const span = policy.spacingMaxSeconds - policy.spacingMinSeconds;
  const seconds = policy.spacingMinSeconds + Math.min(Math.floor(random() * (span + 1)), span);
  return seconds * MS_PER_SECOND;
}

/** The time of the mailbox's latest slot, or null before its first. */
export function lastSlotAt(state: Pick<PacingState, "slots">): number | null {
  return state.slots.reduce<number | null>(
    (latest, slot) => (latest === null || slot.at > latest ? slot.at : latest),
    null,
  );
}

export function slotsOnDay(state: Pick<PacingState, "slots">, day: number): number {
  return state.slots.filter((slot) => dayOf(slot.at) === day).length;
}

export type SlotAnswer =
  | {
      readonly ok: true;
      readonly key: string;
      /** When the send may leave (ms since the epoch); now or later. */
      readonly at: number;
      /** The cap of that day, and how many of its slots are taken with this one. */
      readonly dailyCap: number;
      readonly slotsThatDay: number;
    }
  | { readonly ok: false; readonly reason: "paused" | "stopped" }
  | { readonly ok: false; readonly reason: "daily_cap"; readonly retryAt: number };

/** What the coordinator's `reserveSlot` answers: the token state can refuse first. */
export type ReserveSlotAnswer =
  SlotAnswer | { readonly ok: false; readonly reason: "reconnect_needed" | "stopped" };

/** Slots and bounces older than the bounce window (and today) are no longer needed. */
export function pruned(state: PacingState, now: number): PacingState {
  const keepFrom = Math.min(now - BOUNCE_PAUSE_WINDOW_DAYS * MS_PER_DAY, dayOf(now) * MS_PER_DAY);
  return {
    ...state,
    slots: state.slots.filter((slot) => slot.at >= keepFrom),
    bounces: state.bounces.filter((bounce) => bounce.at >= keepFrom),
  };
}

type Slot = PacingState["slots"][number];

/**
 * Cold slots not yet due: a cold send that is waiting for its time. A reply
 * goes ahead of these (CR-049); slots due now or earlier have left or are
 * leaving and never move.
 */
function isQueuedCold(slot: Slot, now: number): boolean {
  return slot.reply !== true && slot.at > now;
}

/**
 * Places the queued cold slots behind the reply, in their order: one keeps
 * its time when it is already at least SEND_SPACING_MIN_SECONDS after the
 * slot before it, else takes a new random gap; a day that is full moves it
 * to the next UTC midnight, so every day stays within its cap.
 */
function requeued(
  placed: readonly Slot[],
  queued: readonly Slot[],
  rampStartedAt: number,
  policy: PacingPolicy,
  random: () => number,
): Slot[] {
  const slots = [...placed];
  let previous = lastSlotAt({ slots }) ?? Number.NEGATIVE_INFINITY;
  const minGap = policy.spacingMinSeconds * MS_PER_SECOND;
  for (const slot of [...queued].sort((left, right) => left.at - right.at)) {
    let at = slot.at >= previous + minGap ? slot.at : previous + spacingMs(policy, random);
    while (slotsOnDay({ slots }, dayOf(at)) >= dailyCapAt(at, rampStartedAt, policy))
      at = (dayOf(at) + 1) * MS_PER_DAY;
    slots.push({ ...slot, at });
    previous = at;
  }
  return slots;
}

/**
 * Reserves the next slot for the send `key`. The same key answers the slot
 * it already has, so a retried send never takes two. A cold send queues
 * behind every slot. A reply (CR-049, decided by the owner at G1) keeps the
 * spacing and the daily cap, but takes the next free slot ahead of queued
 * cold sends, which move back behind it.
 */
export function reserve(
  state: PacingState,
  key: string,
  policy: PacingPolicy,
  now: number,
  random: () => number,
  priority: SlotPriority = "cold",
): { state: PacingState; answer: SlotAnswer } {
  if (state.stopped) return { state, answer: { ok: false, reason: "stopped" } };
  if (state.pausedAt !== null) return { state, answer: { ok: false, reason: "paused" } };
  const current = pruned(state, now);
  const held = current.slots.find((slot) => slot.key === key);
  if (held !== undefined) {
    const day = dayOf(held.at);
    const answer = {
      ok: true as const,
      key,
      at: held.at,
      dailyCap: dailyCapAt(held.at, current.rampStartedAt, policy),
      slotsThatDay: slotsOnDay(current, day),
    };
    return { state: current, answer };
  }
  const reply = priority === "reply";
  const ahead = reply ? current.slots.filter((slot) => !isQueuedCold(slot, now)) : current.slots;
  const last = lastSlotAt({ slots: ahead });
  const at = last === null ? now : Math.max(now, last + spacingMs(policy, random));
  const dailyCap = dailyCapAt(at, current.rampStartedAt, policy);
  const taken = slotsOnDay({ slots: ahead }, dayOf(at));
  if (taken >= dailyCap) {
    const retryAt = (dayOf(at) + 1) * MS_PER_DAY;
    return { state: current, answer: { ok: false, reason: "daily_cap", retryAt } };
  }
  const rampStartedAt = current.rampStartedAt ?? at;
  const placed: Slot[] = [...ahead, reply ? { key, at, reply: true } : { key, at }];
  const slots = reply
    ? requeued(
        placed,
        current.slots.filter((slot) => isQueuedCold(slot, now)),
        rampStartedAt,
        policy,
        random,
      )
    : placed;
  const next: PacingState = { ...current, rampStartedAt, slots };
  const slotsThatDay = slotsOnDay(next, dayOf(at));
  return { state: next, answer: { ok: true, key, at, dailyCap, slotsThatDay } };
}

/** Gives back the slot of a send that will not go (suppressed, failed before leaving). */
export function release(state: PacingState, key: string): PacingState {
  return { ...state, slots: state.slots.filter((slot) => slot.key !== key) };
}
