/**
 * A scripted network for the app in jsdom: the App Worker's `/config.json`
 * and the API's routes, answered from a table a test can change. Every
 * request is recorded, so a test can check what the app sent.
 */
import { vi } from "vitest";

export const APP_ORIGIN = "http://localhost:3000";
export const API = "https://api.test";

export const BUILDBASE = {
  serverUrl: "https://buildbase.test",
  orgId: "0123456789abcdef01234567",
  clientId: "client_public",
};

export const SESSION = {
  user: { id: "u1", email: "founder@example.com", name: "Fran Founder" },
  sessionId: "session-1",
  signedInAt: 1,
  instanceAdmin: false,
};

export interface Recorded {
  method: string;
  url: string;
  headers: Headers;
  body: unknown;
}

type Answer = Response | (() => Response);
export type Routes = Record<string, Answer>;

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function apiError(
  status: number,
  code: string,
  details: Record<string, unknown> = {},
  message = `${code} happened.`,
): Response {
  return json(status, {
    error: { code, kind: "permanent", message, details, correlationId: "cor_test" },
  });
}

/** The answers of an instance that is set up, with a signed-in person. */
export function readyRoutes(): Routes {
  return {
    "GET /config.json": () => json(200, { apiBaseUrl: API }),
    [`GET ${API}/config.json`]: () => json(200, { apiBaseUrl: API, buildbase: BUILDBASE }),
    [`GET ${API}/v1/auth/session`]: () => json(200, { session: SESSION }),
    // Personas and companies ask for the workspace's own site signals (CR-180): none here.
    [`GET ${API}/v1/site-signals`]: () => json(200, { items: [], next: null, nextCursor: null }),
  };
}

/** The answers before first-run setup. */
export function setupRoutes(): Routes {
  return {
    ...readyRoutes(),
    [`GET ${API}/config.json`]: () =>
      apiError(503, "config.not_configured", {
        missing: ["BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
      }),
    [`GET ${API}/v1/auth/session`]: () => apiError(503, "setup.required"),
    [`GET ${API}/v1/setup/status`]: () =>
      json(200, {
        status: "required",
        adminClaimed: false,
        access: "setup_code",
        vaultReady: true,
      }),
  };
}

export interface FakeNetwork {
  routes: Routes;
  requests: Recorded[];
  sent: (key: string) => Recorded[];
}

export function installNetwork(routes: Routes): FakeNetwork {
  const network: FakeNetwork = {
    routes,
    requests: [],
    sent: (key) => network.requests.filter((request) => `${request.method} ${request.url}` === key),
  };
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const target =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const request = new Request(new URL(target, APP_ORIGIN), init);
    const url = request.url.startsWith(APP_ORIGIN)
      ? request.url.slice(APP_ORIGIN.length)
      : request.url;
    const text = await request.text();
    network.requests.push({
      method: request.method,
      url,
      headers: request.headers,
      body: text === "" ? undefined : (JSON.parse(text) as unknown),
    });
    const answer = network.routes[`${request.method} ${url}`];
    if (answer === undefined) return apiError(404, "test.no_route");
    return typeof answer === "function" ? answer() : answer;
  });
  return network;
}
