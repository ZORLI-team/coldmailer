/**
 * The `fetch` Cloudflare's API is called through: this Worker's own. The
 * Workers tests put a fake Cloudflare API in its place, so no test reaches
 * a real host.
 */
import type { Fetcher } from "../domains/dns/doh.ts";

let current: Fetcher = (input, init) => fetch(input, init);

export const trackingFetch: Fetcher = (input, init) => current(input, init);

/** Replaces the tracking domains' `fetch`; answers the previous one. Tests only. */
export function setTrackingFetch(next: Fetcher): Fetcher {
  const previous = current;
  current = next;
  return previous;
}
