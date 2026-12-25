import { describe, expect, expectTypeOf, it } from "vitest";
import { ApiError, CLIENT_ERROR_CODES, isApiError } from "../src/errors/api-error.ts";
import type { Schemas } from "../src/generated/index.ts";
import { createApiClient, type ApiClientOptions, type CallArgs } from "../src/http/client.ts";
import { createCorrelationIds } from "../src/http/correlation.ts";
import { API_BASE, apiError, json, mockApi, type MockApi } from "./fixtures/mock-api.ts";

const COR_ID = /^cor_[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const page = { items: [], next: null };

function clientFor(api: MockApi, options: Partial<ApiClientOptions> = {}) {
  return createApiClient({ baseUrl: `${API_BASE}/`, fetch: api.fetch, ...options });
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiError)) throw new Error("expected an ApiError");
  return error;
}

describe("API client requests", () => {
  it("AC-F016-3 sends credentials and a fresh correlation id with every request", async () => {
    const api = mockApi().on("GET /v1/events", () => json(page));
    const client = clientFor(api);
    await client.call("listEvents");
    await client.call("listEvents");
    const ids = api.requests.map((request) => request.headers.get("X-Correlation-Id"));
    for (const request of api.requests) {
      expect(request.init.credentials).toBe("include");
      expect(request.init.mode).toBe("cors");
    }
    expect(ids[0]).toMatch(COR_ID);
    expect(ids[1]).toMatch(COR_ID);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("CR-139 downloads a file operation's body as a Blob, and throws its error as call does", async () => {
    const EXPORT = "evt_01JC0000000000000000000001";
    const api = mockApi().on(
      `GET /v1/exports/${EXPORT}/file`,
      () =>
        new Response("zip bytes", { status: 200, headers: { "Content-Type": "application/zip" } }),
    );
    const client = clientFor(api);
    const file = await client.download("downloadExport", { path: { id: EXPORT } });
    expect(file).toBeInstanceOf(Blob);
    expect(await file.text()).toBe("zip bytes");
    expect(api.requests[0]?.init.credentials).toBe("include");
    const refused = mockApi().on(`GET /v1/exports/${EXPORT}/file`, () =>
      apiError(409, "data_rights.export_not_ready"),
    );
    const error = await failure(
      clientFor(refused).download("downloadExport", { path: { id: EXPORT } }),
    );
    expect(error.code).toBe("data_rights.export_not_ready");
  });

  it("AC-F016-3 sends a given correlation id, and the workspace when the app has one", async () => {
    const api = mockApi().on("GET /health", () => json({ status: "ok" }));
    let workspace: string | null = null;
    const client = clientFor(api, { workspaceId: () => workspace });
    await client.call("getHealth", {}, { correlationId: "cor_01JC7Z0000000000000000000B" });
    workspace = "65f0c0ffee0000000000abcd";
    await client.call("getHealth");
    expect(api.requests[0]?.headers.get("X-Correlation-Id")).toBe("cor_01JC7Z0000000000000000000B");
    expect(api.requests[0]?.headers.has("X-Workspace-Id")).toBe(false);
    expect(api.requests[1]?.headers.get("X-Workspace-Id")).toBe("65f0c0ffee0000000000abcd");
  });

  it("AC-F016-3 makes cor_ ULIDs from the clock and randomness", () => {
    const next = createCorrelationIds({ now: () => 0, random: (bytes) => bytes.fill(31) });
    expect(next()).toBe(`cor_0000000000${"Z".repeat(16)}`);
    expect(createCorrelationIds()()).toMatch(COR_ID);
  });

  it("fills path parameters, the query and the JSON body from the typed input", async () => {
    const api = mockApi()
      .on("POST /v1/dead-letters/evt_1%3Anotify/replay", () => json({ deadLetter: {} }, 202))
      .on("GET /v1/events", () => json(page))
      .on("PUT /v1/settings/sending", () => json({ setting: {} }));
    const client = clientFor(api);
    await client.call("replayDeadLetter", { path: { id: "evt_1:notify" } });
    await client.call("listEvents", {
      query: { type: "message.received", limit: 5, before: undefined },
    });
    await client.call("updateSetting", {
      path: { section: "sending" },
      body: { value: { pace: 2 }, version: 3 },
    });
    const [replay, list, update] = api.requests;
    expect(replay?.url.pathname).toBe("/v1/dead-letters/evt_1%3Anotify/replay");
    expect(replay?.init.body).toBeUndefined();
    expect(list?.url.search).toBe("?limit=5&type=message.received");
    expect(update?.headers.get("Content-Type")).toBe("application/json");
    expect(update?.body).toEqual({ value: { pace: 2 }, version: 3 });
  });

  it("CR-211 reads only the chosen fields of a list, and types them", async () => {
    const api = mockApi().on("GET /v1/companies", () =>
      json({ items: [{ id: "co_1", name: "Copperleaf" }], next: null, nextCursor: null }),
    );
    const { items } = await clientFor(api).pick("listCompanies", ["name", "domain"], {
      query: { q: "copper" },
    });
    expect(api.requests[0]?.url.search).toBe("?q=copper&fields=name&fields=domain");
    const names: (string | null)[] = items.map(({ id, name }) => name ?? id);
    expect(names).toEqual(["Copperleaf"]);
    // @ts-expect-error -- a field nobody asked for is not in the items
    expect(items[0]?.people).toBeUndefined();
  });

  it("CR-123 sends Idempotency-Key on a create route when the caller names one, and nothing else", async () => {
    const api = mockApi().on("POST /v1/sequences/seq_1/enrollments", () => json({}, 201));
    const client = clientFor(api);
    const body = { email: "ana@example.com", mailboxId: "mbx_1" };
    await client.call("enrolContact", {
      path: { id: "seq_1" },
      headers: { "Idempotency-Key": "retry-1" },
      body,
    });
    await client.call("enrolContact", { path: { id: "seq_1" }, body });
    expect(api.requests[0]?.headers.get("Idempotency-Key")).toBe("retry-1");
    expect(api.requests[1]?.headers.has("Idempotency-Key")).toBe(false);
  });

  it("AC-F016-2 answers each operation's typed output", async () => {
    const api = mockApi().on("GET /v1/events", () => json(page));
    const result = await clientFor(api).call("listEvents");
    expect(result).toEqual(page);
    expectTypeOf(result).toEqualTypeOf<Schemas.EventPage>();
    expectTypeOf<CallArgs<"getEvent">[0]>().toEqualTypeOf<{ path: { id: string } }>();
    expectTypeOf<CallArgs<"getHealth">[0]>().toEqualTypeOf<Record<string, never> | undefined>();
  });
});

describe("API client errors", () => {
  it("AC-F016-2 maps the API's error answer to a typed ApiError with its code and kind", async () => {
    const api = mockApi().on("POST /v1/dead-letters/x/replay", () =>
      apiError(409, "dead_letter.already_replayed", {
        details: { deadLetterId: "x" },
        correlationId: "cor_01JC7Z0000000000000000000C",
      }),
    );
    const error = await failure(clientFor(api).call("replayDeadLetter", { path: { id: "x" } }));
    expect(error).toMatchObject({
      code: "dead_letter.already_replayed",
      kind: "permanent",
      status: 409,
      details: { deadLetterId: "x" },
      correlationId: "cor_01JC7Z0000000000000000000C",
      operationId: "replayDeadLetter",
      retryable: false,
    });
    expect(error.is("dead_letter.already_replayed")).toBe(true);
    expect(isApiError(error, "dead_letter.already_replayed")).toBe(true);
    expect(isApiError(error, "auth.signed_out")).toBe(false);
    expect(isApiError(new Error("other"))).toBe(false);
  });

  it("AC-F016-2 keeps a retryable kind from the API", async () => {
    const api = mockApi().on("GET /config.json", () =>
      apiError(503, "config.not_configured", { kind: "retryable" }),
    );
    const error = await failure(clientFor(api).call("getConfig"));
    expect(error.code).toBe("config.not_configured");
    expect(error.retryable).toBe(true);
  });

  it("AC-F016-2 a request that gets no answer fails with client.network_failed", async () => {
    const client = createApiClient({
      baseUrl: API_BASE,
      fetch: () => Promise.reject(new TypeError("Failed to fetch")),
      newCorrelationId: () => "cor_01JC7Z0000000000000000000D",
    });
    const error = await failure(client.call("getHealth"));
    expect(error).toMatchObject({
      code: CLIENT_ERROR_CODES.networkFailed,
      kind: "retryable",
      status: 0,
      correlationId: "cor_01JC7Z0000000000000000000D",
    });
    expect(error.cause).toBeInstanceOf(TypeError);
  });

  it("AC-F016-2 an answer not in the API's format fails with client.unexpected_response", async () => {
    const api = mockApi()
      .on("GET /health", () => new Response("<html>bad gateway</html>", { status: 502 }))
      .on("GET /config.json", () => json({ nope: true }, 404, { "X-Correlation-Id": "cor_x" }))
      .on("GET /v1/auth/session", () => new Response("not json", { status: 200 }));
    const client = clientFor(api);
    const gateway = await failure(client.call("getHealth"));
    expect(gateway).toMatchObject({
      code: "client.unexpected_response",
      kind: "retryable",
      status: 502,
    });
    const missing = await failure(client.call("getConfig"));
    expect(missing).toMatchObject({ kind: "permanent", status: 404, correlationId: "cor_x" });
    const garbled = await failure(client.call("readSession"));
    expect(garbled).toMatchObject({ code: "client.unexpected_response", status: 200 });
  });

  it("AC-F016-2 an empty or 204 answer resolves with no body, and an abort is passed through", async () => {
    const api = mockApi()
      .on("POST /v1/auth/signout", () => new Response(null, { status: 204 }))
      .on("GET /health", () => new Response("", { status: 200 }));
    const client = clientFor(api);
    await expect(client.call("signOut")).resolves.toBeUndefined();
    await expect(client.call("getHealth")).resolves.toBeUndefined();
    const abort = new DOMException("stopped", "AbortError");
    const aborting = createApiClient({ baseUrl: API_BASE, fetch: () => Promise.reject(abort) });
    await expect(aborting.call("getHealth")).rejects.toBe(abort);
  });
});
