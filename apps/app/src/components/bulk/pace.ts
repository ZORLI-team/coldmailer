/**
 * How fast many rows are changed (CR-248). The API answers a sign-in a set
 * number of requests a minute, so more rows than BULK_REQUESTS_PER_MINUTE
 * start one after another at that rate, which leaves room for the person's
 * other screens. If the limit is reached all the same, by another tab say,
 * every row waits as long as the API asks and is then tried again.
 */
import { isApiError } from "@ce/client";
import { API_RATE_LIMIT_PERIOD_SECONDS, BULK_REQUESTS_PER_MINUTE } from "@ce/core/constants";
import { MS_PER_MINUTE, MS_PER_SECOND } from "@ce/core/time";

const RATE_LIMITED = "http.rate_limited";
/** Waits for one row before its refusal is shown like any other. */
const TRIES = 3;

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** How long the API asks to wait, or null for any other error. */
function askedToWait(error: unknown): number | null {
  if (!isApiError(error) || error.code !== RATE_LIMITED) return null;
  const seconds = error.details["retryAfterSeconds"];
  return (typeof seconds === "number" ? seconds : API_RATE_LIMIT_PERIOD_SECONDS) * MS_PER_SECOND;
}

/** Runs one request in its turn. `onWait` hears when the limit holds everything up, and when it goes on. */
export function paced(
  rows: number,
  onWait: (waiting: boolean) => void,
): (run: () => Promise<unknown>) => Promise<void> {
  const gap = rows > BULK_REQUESTS_PER_MINUTE ? MS_PER_MINUTE / BULK_REQUESTS_PER_MINUTE : 0;
  /** When the next request may start, and until when the limit holds every one up. */
  let next = 0;
  let heldUntil = 0;
  const turn = async () => {
    const start = Math.max(Date.now(), next);
    next = start + gap;
    if (start > Date.now()) await wait(start - Date.now());
    while (heldUntil > Date.now()) await wait(heldUntil - Date.now());
  };
  return async (run) => {
    for (let tried = 1; ; tried += 1) {
      await turn();
      try {
        await run();
        return;
      } catch (error) {
        const pause = askedToWait(error);
        if (pause === null || tried === TRIES) throw error;
        heldUntil = Math.max(heldUntil, Date.now() + pause);
        onWait(true);
        while (heldUntil > Date.now()) await wait(heldUntil - Date.now());
        onWait(false);
      }
    }
  };
}
