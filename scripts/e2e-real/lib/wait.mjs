// @ts-check
/**
 * Polling with a deadline. The clock is injected, so the dry run moves a
 * fake clock instead of sleeping. The pace is the inbox's own refresh
 * (DRAFT_REFRESH_SECONDS); the deadline is E2E_WAIT_MINUTES per stage.
 */
import { DRAFT_REFRESH_SECONDS } from "@ce/core/constants";

export const MS_PER_SECOND = 1000;
export const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const pace = DRAFT_REFRESH_SECONDS * MS_PER_SECOND;

/**
 * @typedef {object} Clock
 * @property {() => number} now
 * @property {(ms: number) => Promise<void>} sleep
 */

/** @type {Clock} */
export const realClock = {
  now: () => Date.now(),
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/**
 * Reads until `settled` answers a verdict, or the deadline passes.
 * @template T
 * @param {object} options
 * @param {Clock} options.clock
 * @param {number} options.minutes
 * @param {() => Promise<T>} options.read
 * @param {(value: T) => "done" | "failed" | "waiting"} options.settled
 * @returns {Promise<{ outcome: "done" | "failed" | "timed_out", value: T | undefined, waitedMs: number }>}
 */
export async function waitUntil({ clock, minutes, read, settled }) {
  const started = clock.now();
  const deadline = started + minutes * MS_PER_MINUTE;
  /** @type {T | undefined} */
  let value;
  for (;;) {
    value = await read();
    const verdict = settled(value);
    if (verdict !== "waiting") return { outcome: verdict, value, waitedMs: clock.now() - started };
    if (clock.now() >= deadline)
      return { outcome: "timed_out", value, waitedMs: clock.now() - started };
    await clock.sleep(pace);
  }
}

/** @param {number} ms */
export function seconds(ms) {
  return `${Math.round(ms / MS_PER_SECOND)} s`;
}
