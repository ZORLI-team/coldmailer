/**
 * When each waiting email should go (CR-202): the mailbox's next days played
 * through. At every time with room, the email whose turn it is among those
 * due with their window open goes, and the follow-up behind it joins when it
 * falls due, since follow-ups go first and take the room of first emails.
 * Only a forecast: it stores nothing, and replies, stops and emails approved
 * later change it.
 */
import { MS_PER_SECOND } from "@ce/core/time";
import { opensFrom, Planner } from "./planner.ts";
import type { PacingPolicy } from "./policy.ts";
import { byTurn, planGap, stillWaiting } from "./queue.ts";
import type { PacingState, Turn, Waiting } from "./state.ts";

/** An email the caller knows will ask: its key, turn, from when it may go, and what follows it. */
export interface Coming {
  readonly key: string;
  readonly turn: Turn;
  readonly from: number;
  readonly then: readonly number[];
  /** Answered for even when it falls due later (CR-220). */
  readonly wanted?: boolean;
}

/** When one email should go, and what it waits for: its gap, the daily limit or the send window. */
export interface Expected {
  readonly key: string;
  readonly at: number;
  readonly waitsFor: "gap" | "daily_cap" | "window";
}

export interface QueueView {
  readonly paused: boolean;
  /** The emails due now or wanted; another that falls due later only takes its room. */
  readonly emails: Expected[];
}

/** `at` is when it may go. */
type Pending = Waiting & { readonly then: readonly number[] };

/** The follow-up behind an email that went at `at`. */
function behind(sent: Pending, at: number): Pending[] {
  const [delay, ...then] = sent.then;
  if (delay === undefined) return [];
  const due = at + delay;
  return [{ ...sent, key: `${sent.key}+`, followUp: true, since: due, at: due, then }];
}

/** The email that goes at `at`, or when the next one can. */
function nextAt(pending: readonly Pending[], at: number): Pending | number {
  const opens = new Map<string, number>();
  let best: Pending | null = null;
  let soonest = Number.POSITIVE_INFINITY;
  for (const each of pending) {
    if (each.at > at) {
      soonest = Math.min(soonest, each.at);
      continue;
    }
    const zone = each.window === null ? "" : each.timeZone;
    const open = opens.get(zone) ?? opensFrom(at, each);
    opens.set(zone, open);
    if (open > at) soonest = Math.min(soonest, open);
    else if (best === null || byTurn(each, best) < 0) best = each;
  }
  return best ?? soonest;
}

export function forecast(
  state: PacingState | null,
  coming: readonly Coming[],
  policy: PacingPolicy,
  now: number,
): QueueView {
  const slots = state?.slots ?? [];
  const known = new Set(coming.map((each) => each.key));
  const grace = now - policy.spacingMaxSeconds * MS_PER_SECOND;
  const taken = new Map(
    slots.filter((slot) => slot.at >= grace).map((slot) => [slot.key, slot.at]),
  );
  const plan = new Planner(
    slots.map((slot) => slot.at),
    { rampStartedAt: state?.rampStartedAt ?? null, rampDays: state?.rampDays ?? null },
    policy,
  );
  const others = stillWaiting(state?.waiting ?? [], now, policy)
    .filter((each) => !known.has(each.key) && !taken.has(each.key))
    .map((each) => ({ ...each, at: now, then: [] }));
  const emails: Expected[] = [];
  let pending: Pending[] = [...others];
  for (const { key, turn, from, then } of coming) {
    const slot = taken.get(key);
    const email = { ...turn, key, at: Math.max(from, now), then };
    if (slot === undefined) pending.push(email);
    else {
      emails.push({ key, at: Math.max(slot, now), waitsFor: "gap" });
      pending.push(...behind(email, slot));
    }
  }
  const wanted = new Set(coming.filter((each) => each.wanted === true).map((each) => each.key));
  const due = new Set(
    pending.filter((each) => each.at <= now || wanted.has(each.key)).map((each) => each.key),
  );
  let at = now;
  while (due.size > 0) {
    at = plan.nextRoom(at, planGap(policy));
    const next = nextAt(pending, at);
    if (typeof next === "number") {
      at = next;
      continue;
    }
    if (due.delete(next.key) && known.has(next.key)) {
      const opens = opensFrom(now, next);
      const waitsFor = !plan.hasRoom(opens) ? "daily_cap" : opens > now ? "window" : "gap";
      emails.push({ key: next.key, at, waitsFor });
    }
    plan.add(at);
    pending = [...pending.filter((each) => each !== next), ...behind(next, at)];
  }
  return { paused: state !== null && state.pausedAt !== null, emails };
}
