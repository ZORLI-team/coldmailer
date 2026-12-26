/**
 * Lays sends out on a mailbox's timeline (CR-201): each at the earliest time
 * that keeps the gap to its neighbours, the cap in every 24 hours it falls
 * in, and its recipient's send window. The queue (`queue.ts`) asks it who can
 * go now and when each waiting email should; nothing here is stored.
 */
import { MS_PER_DAY } from "@ce/core/time";
import { nextWindowOpening } from "../../../features/sequences/window.ts";
import type { PacingPolicy } from "./policy.ts";
import { dailyCapOn, dayOf, rampDayOf, type RampState } from "./ramp.ts";
import type { Turn } from "./state.ts";

type Hours = Pick<Turn, "timeZone" | "window">;

/** The first time from `at` that the recipient's window is open; `at` without a window. */
export function opensFrom(at: number, hours: Hours | null): number {
  if (hours === null || hours.window === null) return at;
  return nextWindowOpening(at, hours.timeZone, hours.window) ?? at;
}

/** How many of the sorted `times` are at or before `at`. */
function countTo(times: readonly number[], at: number): number {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((times[middle] ?? 0) <= at) low = middle + 1;
    else high = middle;
  }
  return low;
}

export class Planner {
  readonly #times: number[];
  readonly #ramp: RampState;
  readonly #policy: PacingPolicy;
  /** Days laid out here that the ramp has not counted yet: each lifts the cap of the days after it. */
  readonly #newDays = new Set<number>();
  /** The earliest time still worth trying, by start and window: a fuller timeline never frees an earlier one. */
  readonly #tried = new Map<string, number>();

  constructor(times: readonly number[], ramp: RampState, policy: PacingPolicy) {
    this.#times = [...times].sort((left, right) => left - right);
    this.#ramp = ramp;
    this.#policy = policy;
  }

  add(at: number): void {
    this.#times.splice(countTo(this.#times, at), 0, at);
    const { rampDays, rampStartedAt } = this.#ramp;
    const counted = rampDays?.lastDay ?? (rampStartedAt === null ? -1 : Number.POSITIVE_INFINITY);
    if (dayOf(at) > counted) this.#newDays.add(dayOf(at));
  }

  /** The first time from `at` with `gap` ms to the sends on both sides. */
  spacedFrom(at: number, gap: number): number {
    let spaced = at;
    for (let index = countTo(this.#times, at - gap); index < this.#times.length; index += 1) {
      const time = this.#times[index] ?? 0;
      if (time - spaced >= gap) break;
      spaced = Math.max(spaced, time + gap);
    }
    return spaced;
  }

  /** Whether one more send at `at` keeps the cap in every 24 hours that hold it. */
  hasRoom(at: number): boolean {
    return this.#roomFrom(at) === at;
  }

  /** The earliest time from `from` with room and `gap` ms from the others, whatever the recipient's window. */
  nextRoom(from: number, gap: number): number {
    let at = from;
    for (;;) {
      const next = this.#roomFrom(this.spacedFrom(at, gap));
      if (next === at) return at;
      at = next;
    }
  }

  /** Adds a send at its earliest time from `from`, `gap` ms from the others, and answers that time. */
  place(from: number, gap: number, hours: Hours | null): number {
    const zone = hours === null || hours.window === null ? "" : hours.timeZone;
    const key = `${String(from)} ${zone}`;
    let at = Math.max(from, this.#tried.get(key) ?? from);
    for (;;) {
      const next = this.#roomFrom(this.spacedFrom(opensFrom(at, hours), gap));
      if (next === at) break;
      at = next;
    }
    this.#tried.set(key, at);
    this.add(at);
    return at;
  }

  /** `at` when it has room, else the next time worth trying. */
  #roomFrom(at: number): number {
    const times = this.#times;
    const upTo = countTo(times, at);
    const before = upTo - countTo(times, at - MS_PER_DAY);
    const cap = this.#capOn(at);
    if (before >= cap) return (times[upTo - cap] ?? at) + MS_PER_DAY;
    // A later send's own 24 hours may hold this one too: go past the last that is full.
    for (let index = countTo(times, at + MS_PER_DAY - 1) - 1; index >= upTo; index -= 1) {
      const end = times[index] ?? 0;
      if (index + 1 - countTo(times, end - MS_PER_DAY) >= this.#capOn(end)) return end;
    }
    return at;
  }

  #capOn(at: number): number {
    const day = dayOf(at);
    const more = [...this.#newDays].filter((each) => each < day).length;
    return dailyCapOn(rampDayOf(this.#ramp, day) + more, this.#policy);
  }
}
