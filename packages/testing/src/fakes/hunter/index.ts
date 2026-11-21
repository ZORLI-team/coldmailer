/**
 * `@ce/testing/fakes/hunter`: an in-memory Hunter Email Finder for contact
 * finding tests. Pass `fake.fetch` as the adapter's fetch: it answers `GET
 * https://api.hunter.io/v2/email-finder` for the one key it knows (in the
 * `X-API-KEY` header), from the people a test set, and refuses every other
 * host. Nothing reaches Hunter; the key is made up.
 */

export const FAKE_HUNTER_KEY = "hunter-fake-key-0000000000000000";
export const HUNTER_HOST = "api.hunter.io";

/** How the next searches fail, as Hunter would. */
export type FakeHunterFailure =
  "unauthorized" | "usage_exceeded" | "rate_limited" | "unavailable" | "garbled";

export interface FakeHunter {
  /** Addresses Hunter knows, keyed `<domain> <first> <last>` (lower case; `<domain> <full name>` for one name). */
  readonly people: Map<string, { email: string; score: number | null }>;
  /** The query of every search, in order. */
  readonly searches: Record<string, string>[];
  /** Every URL a request went to, in order (any host). */
  readonly requested: string[];
  /** The next searches' failures, in order; searches succeed once they run out. */
  readonly failures: FakeHunterFailure[];
  /** Throw on every request, as a network failure would. */
  offline: boolean;
  /** Adds a person Hunter knows. */
  know(domain: string, name: string, email: string, score?: number | null): void;
  readonly fetch: typeof fetch;
}

function statusOf(failure: Exclude<FakeHunterFailure, "garbled">): number {
  switch (failure) {
    case "unauthorized":
      return 401;
    case "usage_exceeded":
      return 429;
    case "rate_limited":
      return 403;
    case "unavailable":
      return 503;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** The key a person is known by. */
export function hunterPersonKey(domain: string, name: string): string {
  return `${domain} ${name}`.toLowerCase().replace(/\s+/g, " ").trim();
}

export function createFakeHunter(): FakeHunter {
  const fake: FakeHunter = {
    people: new Map(),
    searches: [],
    requested: [],
    failures: [],
    offline: false,
    know(domain, name, email, score = null) {
      fake.people.set(hunterPersonKey(domain, name), { email, score });
    },
    fetch: (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      fake.requested.push(request.url);
      if (fake.offline) return Promise.reject(new TypeError("network down"));
      const url = new URL(request.url);
      if (url.hostname !== HUNTER_HOST)
        return Promise.reject(new TypeError(`The fake Hunter does not answer ${url.hostname}.`));
      if (request.method !== "GET" || url.pathname !== "/v2/email-finder")
        return Promise.resolve(json({ errors: [{ id: "not_found" }] }, 404));
      if (request.headers.get("x-api-key") !== FAKE_HUNTER_KEY)
        return Promise.resolve(
          json({ errors: [{ id: "authentication_failed" }] }, statusOf("unauthorized")),
        );
      const query = Object.fromEntries(url.searchParams.entries());
      fake.searches.push(query);
      const failure = fake.failures.shift();
      if (failure === "garbled")
        return Promise.resolve(new Response("<html>oops</html>", { status: 200 }));
      if (failure !== undefined)
        return Promise.resolve(json({ errors: [{ id: failure }] }, statusOf(failure)));
      const name = query["full_name"] ?? `${query["first_name"] ?? ""} ${query["last_name"] ?? ""}`;
      const known = fake.people.get(hunterPersonKey(query["domain"] ?? "", name));
      return Promise.resolve(
        json({
          data: {
            first_name: query["first_name"] ?? null,
            last_name: query["last_name"] ?? null,
            email: known?.email ?? null,
            score: known?.score ?? null,
            domain: query["domain"] ?? null,
          },
          meta: { params: query },
        }),
      );
    },
  };
  return fake;
}
