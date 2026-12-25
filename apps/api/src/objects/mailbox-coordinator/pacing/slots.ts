/**
 * Send slots (AC-F021-2): when the next send from a mailbox may leave. A
 * slot is never earlier than a random gap of SEND_SPACING_MIN_SECONDS to
 * SEND_SPACING_MAX_SECONDS after the mailbox's last slot, and no 24 hours
 * hold more slots than the cap (a rolling day, so a mailbox far from UTC
 * cannot send a cap and a half in one working day, CR-139): RAMP_START_PER_DAY
 * on the ramp's first day, RAMP_STEP_PER_DAY more on each further day the
 * mailbox had slots on (a pause does not climb it), never above the warmed
 * cap. A slot held past its time by more than SEND_SPACING_MAX_SECONDS was
 * never used (a send waiting for its window): it is given up and the send
 * queues again, so held sends do not all leave together. An approved reply
 * takes the next slot ahead of queued cold sends (CR-049), also when the cap
 * is used up: it counts toward the cap but is never held back by it
 * (CR-200). Pure functions over the pacing state; the coordinator stores the
 * result.
 */
import { BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import type { PacingPolicy } from "./policy.ts";
import type { PacingState, RampDays, SlotPriority } from "./state.ts";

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

type RampState = Pick<PacingState, "rampStartedAt" | "rampDays">;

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

/** The time of the mailbox's latest slot, or null before its first. */
export function lastSlotAt(state: Pick<PacingState, "slots">): number | null {
  return state.slots.reduce<number | null>(
    (latest, slot) => (latest === null || slot.at > latest ? slot.at : latest),
    null,
  );
}

/** The slots in the 24 hours up to `at`, `at` included: what counts toward its cap. */
export function slotsInDayTo(state: Pick<PacingState, "slots">, at: number): number {
  return state.slots.filter((slot) => slot.at > at - MS_PER_DAY && slot.at <= at).length;
}

/** The first time from `at` whose 24 hours hold fewer than `cap` of these slots. */
function freeFrom(slots: readonly Slot[], at: number, cap: number): number {
  const recent = slots
    .filter((slot) => slot.at > at - MS_PER_DAY && slot.at <= at)
    .map((slot) => slot.at)
    .sort((left, right) => left - right);
  if (recent.length < cap) return at;
  return (recent[recent.length - cap] ?? at) + MS_PER_DAY;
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

/** Slots and problems older than the bounce window (and today) are no longer needed. */
export function pruned(state: PacingState, now: number): PacingState {
  const keepFrom = Math.min(now - BOUNCE_PAUSE_WINDOW_DAYS * MS_PER_DAY, dayOf(now) * MS_PER_DAY);
  return {
    ...state,
    slots: state.slots.filter((slot) => slot.at >= keepFrom),
    bounces: state.bounces.filter((bounce) => bounce.at >= keepFrom),
    refusals: state.refusals.filter((refusal) => refusal.at >= keepFrom),
    complaints: state.complaints.filter((complaint) => complaint.at >= keepFrom),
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
 * slot before it, else takes a new random gap; when its 24 hours are full it
 * waits until one of their slots leaves them, so every day stays within its
 * cap.
 */
function requeued(
  placed: readonly Slot[],
  queued: readonly Slot[],
  ramp: RampState,
  policy: PacingPolicy,
  random: () => number,
): { slots: Slot[]; ramp: RampState } {
  const slots = [...placed];
  let rampNow = ramp;
  let previous = lastSlotAt({ slots }) ?? Number.NEGATIVE_INFINITY;
  const minGap = policy.spacingMinSeconds * MS_PER_SECOND;
  for (const slot of [...queued].sort((left, right) => left.at - right.at)) {
    let at = slot.at >= previous + minGap ? slot.at : previous + spacingMs(policy, random);
    while (slotsInDayTo({ slots }, at) >= capAt(rampNow, at, policy))
      at = freeFrom(slots, at, capAt(rampNow, at, policy));
    slots.push({ ...slot, at });
    rampNow = { ...rampNow, rampDays: rampAfter(rampNow, dayOf(at)) };
    previous = at;
  }
  return { slots, ramp: rampNow };
}

/**
 * Reserves the next slot for the send `key`. The same key answers the slot
 * it already has, so a retried send never takes two. A cold send queues
 * behind every slot. A reply (CR-049) keeps the spacing, but takes the next
 * slot ahead of queued cold sends, which move back behind it. It counts
 * toward the daily cap without waiting for it (CR-200, asked for by the
 * owner): someone waits for the answer, so only cold sends make room.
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
  const kept = pruned(state, now);
  const held = kept.slots.find((slot) => slot.key === key);
  if (held !== undefined && held.at >= now - policy.spacingMaxSeconds * MS_PER_SECOND) {
    const answer = {
      ok: true as const,
      key,
      at: held.at,
      dailyCap: capAt(kept, held.at, policy),
      slotsThatDay: slotsInDayTo(kept, held.at),
    };
    return { state: kept, answer };
  }
  // A slot long past its time was never used: it is given up and the send queues again.
  const current = held === undefined ? kept : release(kept, key);
  const reply = priority === "reply";
  const ahead = reply ? current.slots.filter((slot) => !isQueuedCold(slot, now)) : current.slots;
  const last = lastSlotAt({ slots: ahead });
  const at = last === null ? now : Math.max(now, last + spacingMs(policy, random));
  const dailyCap = capAt(current, at, policy);
  if (!reply && slotsInDayTo({ slots: ahead }, at) >= dailyCap) {
    const retryAt = freeFrom(ahead, at, dailyCap);
    return { state: current, answer: { ok: false, reason: "daily_cap", retryAt } };
  }
  const ramp: RampState = {
    rampStartedAt: current.rampStartedAt ?? at,
    rampDays: rampAfter(current, dayOf(at)),
  };
  const placed: Slot[] = [...ahead, reply ? { key, at, reply: true } : { key, at }];
  const moved = reply
    ? requeued(
        placed,
        current.slots.filter((slot) => isQueuedCold(slot, now)),
        ramp,
        policy,
        random,
      )
    : { slots: placed, ramp };
  const next: PacingState = { ...current, ...moved.ramp, slots: moved.slots };
  const slotsThatDay = slotsInDayTo(next, at);
  return { state: next, answer: { ok: true, key, at, dailyCap, slotsThatDay } };
}

/** Gives back the slot of a send that will not go (suppressed, failed before leaving). */
export function release(state: PacingState, key: string): PacingState {
  return { ...state, slots: state.slots.filter((slot) => slot.key !== key) };
}
