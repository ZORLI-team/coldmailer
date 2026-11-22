/**
 * `@ce/testing/fakes/zerobounce`: an in-memory ZeroBounce validate API for
 * contact verification tests. Pass `fake.fetch` as the adapter's fetch: it
 * answers `GET https://api.zerobounce.net/v2/validate` for the one key it
 * knows, with the status a test set for each address (`unknown` for the
 * rest), and refuses every other host. Nothing reaches ZeroBounce; the key
 * is made up.
 */

export const FAKE_ZEROBOUNCE_KEY = "zb-fake-key-0000000000000000";
export const ZEROBOUNCE_HOST = "api.zerobounce.net";

/** How the next checks fail, as ZeroBounce would. */
export type FakeZeroBounceFailure = "no_credits" | "rate_limited" | "unavailable" | "garbled";

export interface FakeZeroBounce {
  /** ZeroBounce's status for each address (lower case): `valid`, `invalid`, `catch-all` and the rest. */
  readonly statuses: Map<string, string>;
  /** Every address checked, in order. */
  readonly checked: string[];
  /** Every URL a request went to, in order (any host). */
  readonly requested: string[];
  /** The next checks' failures, in order; checks succeed once they run out. */
  readonly failures: FakeZeroBounceFailure[];
  /** Throw on every request, as a network failure would. */
  offline: boolean;
  readonly fetch: typeof fetch;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function createFakeZeroBounce(): FakeZeroBounce {
  const fake: FakeZeroBounce = {
    statuses: new Map(),
    checked: [],
    requested: [],
    failures: [],
    offline: false,
    fetch: (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      fake.requested.push(request.url);
      if (fake.offline) return Promise.reject(new TypeError("network down"));
      const url = new URL(request.url);
      if (url.hostname !== ZEROBOUNCE_HOST)
        return Promise.reject(
          new TypeError(`The fake ZeroBounce does not answer ${url.hostname}.`),
        );
      if (request.method !== "GET" || url.pathname !== "/v2/validate")
        return Promise.resolve(json({ error: "Not found" }, 404));
      // ZeroBounce answers a refused key with 200 and an error text.
      if (url.searchParams.get("api_key") !== FAKE_ZEROBOUNCE_KEY)
        return Promise.resolve(
          json({ error: "Invalid API key or your account ran out of credits" }),
        );
      const address = (url.searchParams.get("email") ?? "").toLowerCase();
      fake.checked.push(address);
      const failure = fake.failures.shift();
      if (failure === "garbled") return Promise.resolve(new Response("oops", { status: 200 }));
      if (failure === "no_credits")
        return Promise.resolve(
          json({ error: "Invalid API key or your account ran out of credits" }),
        );
      if (failure === "rate_limited") return Promise.resolve(json({ error: "slow down" }, 429));
      if (failure === "unavailable") return Promise.resolve(json({ error: "down" }, 503));
      const status = fake.statuses.get(address) ?? "unknown";
      return Promise.resolve(
        json({
          address,
          status,
          sub_status: status === "invalid" ? "mailbox_not_found" : "",
          free_email: false,
          mx_found: "true",
        }),
      );
    },
  };
  return fake;
}
