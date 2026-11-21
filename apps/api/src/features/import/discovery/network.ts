/**
 * The `fetch` discovery adapters reach their provider through: this
 * Worker's own. The Workers tests put a fake provider in its place, so no
 * test reaches a real host.
 */
let current: typeof fetch = (input, init) => fetch(input, init);

export const discoveryFetch: typeof fetch = (input, init) => current(input, init);

/** Replaces the discovery `fetch`; answers the previous one. Tests only. */
export function setDiscoveryFetch(next: typeof fetch): typeof fetch {
  const previous = current;
  current = next;
  return previous;
}
