/**
 * The `fetch` the offer agent reads a product page through: this Worker's
 * own. The Workers tests put a fake site in its place, so no test reaches a
 * real host.
 */
export type PageFetch = (input: string, init: RequestInit) => Promise<Response>;

let current: PageFetch = (input, init) => fetch(input, init);

export const offerPageFetch: PageFetch = (input, init) => current(input, init);

/** Replaces the offer agent's `fetch`; answers the previous one. Tests only. */
export function setOfferPageFetch(next: PageFetch): PageFetch {
  const previous = current;
  current = next;
  return previous;
}
