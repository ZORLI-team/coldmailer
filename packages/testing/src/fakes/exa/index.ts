/**
 * `@ce/testing/fakes/exa`: an in-memory Exa search API for discovery tests.
 * Pass `fake.fetch` as the adapter's fetch: it answers `POST
 * https://api.exa.ai/search` for the one key it knows, from the results a
 * test set (all of them when the query names none of their words), and
 * refuses every other host. Nothing reaches Exa; the key is made up.
 */

export const FAKE_EXA_KEY = "exa-fake-key-0000000000000000";
export const EXA_HOST = "api.exa.ai";

export interface FakeExaResult {
  readonly url: string;
  readonly title: string | null;
}

/** How the next searches fail, as Exa would. */
export type FakeExaFailure =
  "unauthorized" | "no_credits" | "rate_limited" | "unavailable" | "garbled";

export interface FakeExa {
  /** What every search answers (the fake does not rank). */
  readonly results: FakeExaResult[];
  /** The body of every search request, in order. */
  readonly searches: Record<string, unknown>[];
  /** Every URL a request went to, in order (any host). */
  readonly requested: string[];
  /** The next searches' failures, in order; searches succeed once they run out. */
  readonly failures: FakeExaFailure[];
  /** Throw on every request, as a network failure would. */
  offline: boolean;
  readonly fetch: typeof fetch;
}

/** The HTTP status Exa answers for each failure. */
function statusOf(failure: Exclude<FakeExaFailure, "garbled">): number {
  switch (failure) {
    case "unauthorized":
      return 401;
    case "no_credits":
      return 402;
    case "rate_limited":
      return 429;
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

export function createFakeExa(results: readonly FakeExaResult[] = []): FakeExa {
  const fake: FakeExa = {
    results: [...results],
    searches: [],
    requested: [],
    failures: [],
    offline: false,
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      fake.requested.push(request.url);
      if (fake.offline) throw new TypeError("network down");
      const url = new URL(request.url);
      if (url.hostname !== EXA_HOST)
        throw new TypeError(`The fake Exa does not answer ${url.hostname}.`);
      if (request.method !== "POST" || url.pathname !== "/search")
        return json({ error: "Not found" }, 404);
      if (request.headers.get("x-api-key") !== FAKE_EXA_KEY)
        return json({ error: "Invalid API key" }, statusOf("unauthorized"));
      const body = (await request.json()) as Record<string, unknown>;
      fake.searches.push(body);
      const failure = fake.failures.shift();
      if (failure === "garbled") return new Response("<html>oops</html>", { status: 200 });
      if (failure !== undefined) return json({ error: failure }, statusOf(failure));
      const wanted = typeof body.numResults === "number" ? body.numResults : fake.results.length;
      return json({
        requestId: "fake-request",
        results: fake.results.slice(0, wanted).map((result, at) => ({
          id: `fake-${String(at)}`,
          url: result.url,
          title: result.title,
        })),
      });
    },
  };
  return fake;
}
