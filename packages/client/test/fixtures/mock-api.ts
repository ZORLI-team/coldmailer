/**
 * A mocked API server for the client's tests: a `fetch` that answers from a
 * route table (`"GET /v1/events"` to a handler) and records every request
 * with the init the client gave it, so tests can check credentials and
 * headers as the browser would receive them.
 */
import type { FetchLike } from "../../src/http/client.ts";

export interface RecordedRequest {
  readonly method: string;
  readonly url: URL;
  readonly init: RequestInit;
  readonly headers: Headers;
  readonly body: unknown;
}

export type MockHandler = (request: RecordedRequest) => Response | Promise<Response>;

export const API_BASE = "https://api.example.test";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export function apiError(
  status: number,
  code: string,
  extra: { kind?: string; details?: Record<string, unknown>; correlationId?: string } = {},
): Response {
  return json(
    {
      error: {
        code,
        kind: extra.kind ?? "permanent",
        message: `Failed with ${code}.`,
        details: extra.details ?? {},
        correlationId: extra.correlationId ?? "cor_01JC7Z0000000000000000000A",
      },
    },
    status,
  );
}

export interface MockApi {
  readonly fetch: FetchLike;
  readonly requests: RecordedRequest[];
  on(route: string, handler: MockHandler): MockApi;
}

export function mockApi(): MockApi {
  const routes = new Map<string, MockHandler>();
  const requests: RecordedRequest[] = [];
  const api: MockApi = {
    requests,
    on(route, handler) {
      routes.set(route, handler);
      return api;
    },
    fetch: async (url, init) => {
      const parsed = new URL(url);
      const method = init.method ?? "GET";
      const text = typeof init.body === "string" ? init.body : undefined;
      const request: RecordedRequest = {
        method,
        url: parsed,
        init,
        headers: new Headers(init.headers),
        body: text === undefined ? undefined : (JSON.parse(text) as unknown),
      };
      requests.push(request);
      const handler = routes.get(`${method} ${parsed.pathname}`);
      if (handler === undefined) return apiError(404, "resource.not_found");
      return handler(request);
    },
  };
  return api;
}
