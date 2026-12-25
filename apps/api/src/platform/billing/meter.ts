/**
 * What one unit of work used, for hosted credits (CR-051, CR-072): the time
 * its Browser Run reads took. `meteredBrowser` wraps the `BROWSER` binding
 * of the work; `creditsOf` turns the total into credits, rounded up.
 */
import { BILLING_BROWSER_SECONDS_PER_CREDIT } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import type { BrowserQuickActions } from "../../workflows/research/fetch/browser.ts";

export interface Meter {
  /** Browser Run time, in milliseconds. */
  browserMs: number;
}

export function newMeter(): Meter {
  return { browserMs: 0 };
}

/** The credits the work used, rounded up. */
export function creditsOf(meter: Meter): number {
  return Math.ceil(meter.browserMs / MS_PER_SECOND / BILLING_BROWSER_SECONDS_PER_CREDIT);
}

/** The Browser Run binding, adding the time of each read to `meter`, answered or not. */
export function meteredBrowser(
  browser: BrowserQuickActions,
  meter: Meter,
  now: () => number,
): BrowserQuickActions {
  return Object.freeze({
    async quickAction(action, options) {
      const started = now();
      try {
        return await browser.quickAction(action, options);
      } finally {
        meter.browserMs += Math.max(0, now() - started);
      }
    },
  } satisfies BrowserQuickActions);
}
