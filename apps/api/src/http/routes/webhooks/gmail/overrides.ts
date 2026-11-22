/**
 * What the Gmail push route reaches outside the Worker: Google's published
 * keys over `fetch` (through the Gmail adapter) and the clock. Tests swap in
 * the fake Google's fetch and a fake clock.
 */
export interface GmailPushOverrides {
  readonly fetch: typeof fetch;
  now(): number;
}

const workers: GmailPushOverrides = {
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
};
let current: GmailPushOverrides = workers;

export function gmailPushOverrides(): GmailPushOverrides {
  return current;
}

/** Replaces them; answers the previous ones. Tests only. */
export function setGmailPushOverrides(next: Partial<GmailPushOverrides>): GmailPushOverrides {
  const previous = current;
  current = { ...current, ...next };
  return previous;
}
