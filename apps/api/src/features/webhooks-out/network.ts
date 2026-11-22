/**
 * The `fetch` deliveries are posted with, and the feature's clock. The
 * Workers tests put a fake receiver and a fake clock in their place, so no
 * test reaches a real host.
 */
import type { Fetcher } from "../domains/dns/doh.ts";

let current: Fetcher = (input, init) => fetch(input, init);
let clock: () => number = Date.now;

export const webhookFetch: Fetcher = (input, init) => current(input, init);
export const webhookNow = (): number => clock();

/** Replaces the deliveries' `fetch`; answers the previous one. Tests only. */
export function setWebhookFetch(next: Fetcher): Fetcher {
  const previous = current;
  current = next;
  return previous;
}

/** Replaces the webhooks' and API keys' clock; answers the previous one. Tests only. */
export function setWebhookClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}
