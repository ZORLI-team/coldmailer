/**
 * The `fetch` contact finding reaches outside through: DNS-over-HTTPS for
 * the MX check, and the finders and verifiers a workspace turned on. It is
 * this Worker's own; the Workers tests put a fake resolver and fake
 * providers in its place, so no test reaches a real host.
 */
let current: typeof fetch = (input, init) => fetch(input, init);

export const contactsFetch: typeof fetch = (input, init) => current(input, init);

/** Replaces the contacts `fetch`; answers the previous one. Tests only. */
export function setContactsFetch(next: typeof fetch): typeof fetch {
  const previous = current;
  current = next;
  return previous;
}
