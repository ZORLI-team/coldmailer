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
import { MS_PER_DAY, MS_PER_SECOND } from "@ce/core/time";
import type { PacingPolicy } from "./policy.ts";
import { Planner } from "./planner.ts";
import { stillWaiting, takeTurn } from "./queue.ts";
import { capAt, dayOf, rampAsOf, spacingMs, type RampState } from "./ramp.ts";
import type { PacingState, SlotPriority, Turn } from "./state.ts";

export { capAt, dailyCapOn, dayOf, rampAfter, rampDayOf, spacingMs } from "./ramp.ts";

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
  | {
      readonly ok: false;
      /** No room, or none before others whose turn comes first; or the slot would fall outside the send window. */
      readonly reason: "daily_cap" | "window";
      readonly retryAt: number;
    };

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
 * Whether a slot moves back for the send asking: a cold one not yet due for
 * a reply (CR-049), and a first email's not yet due for a follow-up (CR-201).
 * Slots due now or earlier have left or are leaving and never move.
 */
function givesWay(slot: Slot, asking: Asking, now: number): boolean {
  if (slot.at <= now || slot.reply === true) return false;
  return asking.priority === "reply" || (asking.turn?.followUp === true && slot.followUp !== true);
}

/**
 * Places the slots that gave way behind the new one, in their order: one
 * keeps its time while it is at least SEND_SPACING_MIN_SECONDS from the
 * others and its 24 hours have room, else takes the next time that does.
 */
function requeued(
  placed: readonly Slot[],
  queued: readonly Slot[],
  ramp: RampState,
  policy: PacingPolicy,
  random: () => number,
): Slot[] {
  const slots = [...placed];
  const plan = new Planner(
    placed.map((slot) => slot.at),
    ramp,
    policy,
  );
  const minGap = policy.spacingMinSeconds * MS_PER_SECOND;
  for (const slot of [...queued].sort((left, right) => left.at - right.at)) {
    const kept = plan.spacedFrom(slot.at, minGap) === slot.at;
    const at = plan.place(slot.at, kept ? minGap : spacingMs(policy, random), null);
    slots.push({ ...slot, at });
  }
  return slots;
}

/** Who asks for a slot: an approved reply or a cold send, and a sequence email's turn. */
export interface Asking {
  readonly priority: SlotPriority;
  readonly turn: Turn | null;
}

/**
 * When a reply leaves: a gap after the last slot `ahead`, or in the first
 * slot giving way when that is sooner. Without the second part, a reply that
 * drew a long gap left behind a cold send that drew a short one (CR-236).
 */
function replyAt(
  state: PacingState,
  ahead: readonly Slot[],
  spaced: number,
  policy: PacingPolicy,
): number {
  const last = lastSlotAt({ slots: ahead });
  if (last === null) return spaced;
  const from = last + policy.spacingMinSeconds * MS_PER_SECOND;
  const queued = state.slots.filter((slot) => !ahead.includes(slot) && slot.at >= from);
  return Math.min(spaced, ...queued.map((slot) => slot.at));
}

const COLD: Asking = { priority: "cold", turn: null };

/** Where the slot goes among those `ahead` of it, or why it must wait. */
function slotFor(
  state: PacingState,
  ahead: readonly Slot[],
  key: string,
  asking: Asking,
  policy: PacingPolicy,
  now: number,
  random: () => number,
): ReturnType<typeof takeTurn> {
  const gap = spacingMs(policy, random);
  if (asking.turn !== null)
    return takeTurn({ ...state, slots: ahead }, key, asking.turn, policy, now, gap);
  const last = lastSlotAt({ slots: ahead });
  const at = last === null ? now : Math.max(now, last + gap);
  // A reply counts toward the cap but never waits for it (CR-200).
  if (asking.priority === "reply") return { free: true, at: replyAt(state, ahead, at, policy) };
  const dailyCap = capAt(state, at, policy);
  if (slotsInDayTo({ slots: ahead }, at) < dailyCap) return { free: true, at };
  return { free: false, reason: "daily_cap", retryAt: freeFrom(ahead, at, dailyCap) };
}

/**
 * Reserves the next slot for the send `key`. The same key answers the slot
 * it already has, so a retried send never takes two. A reply (CR-049) keeps
 * the spacing, but takes the next slot ahead of queued cold sends, which
 * move back behind it. It counts toward the daily cap without waiting for it
 * (CR-200, asked for by the owner): someone waits for the answer, so only
 * cold sends make room. A sequence's email comes with its turn (CR-201,
 * `queue.ts`); a cold send without one queues behind every slot.
 */
export function reserve(
  state: PacingState,
  key: string,
  policy: PacingPolicy,
  now: number,
  random: () => number,
  asking: Asking = COLD,
): { state: PacingState; answer: SlotAnswer } {
  if (state.stopped) return { state, answer: { ok: false, reason: "stopped" } };
  if (state.pausedAt !== null) return { state, answer: { ok: false, reason: "paused" } };
  const recent = pruned(state, now);
  const kept = { ...recent, waiting: stillWaiting(recent.waiting, now, policy) };
  const held = kept.slots.find((slot) => slot.key === key);
  if (held !== undefined && held.at >= now - policy.spacingMaxSeconds * MS_PER_SECOND) {
    const answer = {
      ok: true as const,
      key,
      at: held.at,
      dailyCap: capAt(kept, held.at, policy),
      slotsThatDay: slotsInDayTo(kept, held.at),
    };
    return { state: { ...kept, rampDays: rampAsOf(kept, held.at, now) }, answer };
  }
  // A slot long past its time was never used: it is given up and the send queues again.
  const current = release(kept, key);
  const ahead = current.slots.filter((slot) => !givesWay(slot, asking, now));
  const place = slotFor(current, ahead, key, asking, policy, now, random);
  if (!place.free) {
    const { reason, retryAt } = place;
    const waiting =
      asking.turn === null
        ? current.waiting
        : [...current.waiting, { ...asking.turn, key, at: retryAt }];
    return { state: { ...current, waiting }, answer: { ok: false, reason, retryAt } };
  }
  const { at } = place;
  const dailyCap = capAt(current, at, policy);
  const ramp: RampState = {
    rampStartedAt: current.rampStartedAt ?? at,
    rampDays: rampAsOf(current, at, now),
  };
  const slot: Slot = {
    key,
    at,
    ...(asking.priority === "reply" ? { reply: true as const } : {}),
    ...(asking.turn?.followUp === true ? { followUp: true as const } : {}),
  };
  const moving = current.slots.filter((each) => givesWay(each, asking, now));
  const slots = requeued([...ahead, slot], moving, ramp, policy, random);
  const next: PacingState = { ...current, ...ramp, slots };
  return {
    state: next,
    answer: { ok: true, key, at, dailyCap, slotsThatDay: slotsInDayTo(next, at) },
  };
}

/** Gives back the slot of a send that will not go (suppressed, failed before leaving). */
export function release(state: PacingState, key: string): PacingState {
  return {
    ...state,
    slots: state.slots.filter((slot) => slot.key !== key),
    waiting: state.waiting.filter((each) => each.key !== key),
  };
}
