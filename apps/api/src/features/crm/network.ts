/**
 * The `fetch` CRM adapters reach their provider through: this Worker's own.
 * The Workers tests put a fake HubSpot in its place, so no test reaches a
 * real host.
 */
let current: typeof fetch = (input, init) => fetch(input, init);

export const crmFetch: typeof fetch = (input, init) => current(input, init);

/** Replaces the CRM `fetch`; answers the previous one. Tests only. */
export function setCrmFetch(next: typeof fetch): typeof fetch {
  const previous = current;
  current = next;
  return previous;
}
