import { MS_PER_SECOND } from "@ce/core/time";
import { FAKE_EPOCH } from "../fixtures/buildbase.ts";

/** A source of the current time, in milliseconds since the epoch. */
export interface Clock {
  now(): number;
}

/** The real clock, for the dev servers. */
export const systemClock: Clock = { now: () => Date.now() };

/** A clock that moves only when a test moves it. */
export class FakeClock implements Clock {
  #now: number;

  constructor(start: number = FAKE_EPOCH) {
    this.#now = start;
  }

  now(): number {
    return this.#now;
  }

  /** Moves the clock forward by `ms` milliseconds. */
  advance(ms: number): void {
    this.#now += ms;
  }

  set(time: number): void {
    this.#now = time;
  }
}

/** Seconds since the epoch, as BuildBase writes timestamps in webhook headers. */
export function unixSeconds(clock: Clock): number {
  return Math.floor(clock.now() / MS_PER_SECOND);
}
