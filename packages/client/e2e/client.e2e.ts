/**
 * The client in Chromium against a mocked API on another origin of the same
 * site: the session cookie the API sets travels with later requests, the
 * correlation and workspace headers pass CORS, and failures arrive as typed
 * errors. `pnpm --filter @ce/client test:e2e`.
 */
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServers, type Servers } from "./servers.ts";

interface Outcome {
  readonly ok: boolean;
  readonly data?: unknown;
  readonly code?: string;
  readonly kind?: string;
  readonly status?: number;
}

let servers: Servers;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  servers = await startServers();
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.goto(servers.appOrigin);
});

afterAll(async () => {
  await browser.close();
  await servers.close();
});

function call(operation: string, input: unknown, apiOrigin = servers.apiOrigin): Promise<Outcome> {
  return page.evaluate(
    async ([base, id, body]) => {
      const { createApiClient, isApiError } = (
        window as unknown as { ceClient: typeof import("./browser-entry.ts") }
      ).ceClient;
      const client = createApiClient({
        baseUrl: base,
        workspaceId: () => "65f0c0ffee0000000000abcd",
      });
      try {
        const run = client.call as (name: string, input: unknown) => Promise<unknown>;
        return { ok: true, data: await run(id, body) };
      } catch (error) {
        if (!isApiError(error)) return { ok: false, code: String(error) };
        return { ok: false, code: error.code, kind: error.kind, status: error.status };
      }
    },
    [apiOrigin, operation, input] as const,
  );
}

describe("the client in a browser", () => {
  it("AC-F016-3 sends the session cookie the API set, with credentials, across origins", async () => {
    const signedOut = await call("readSession", {});
    expect(signedOut).toMatchObject({ ok: false, code: "auth.signed_out", status: 401 });
    expect(await call("verifySignIn", { body: { code: "e2e" } })).toMatchObject({ ok: true });
    expect(await call("readSession", {})).toEqual({
      ok: true,
      data: { session: { signedIn: true } },
    });
    const [, , session] = servers.seen;
    expect(session?.cookie).toContain("ce_session=e2e-session");
  });

  it("AC-F016-3 every request passes CORS with its correlation id and workspace", () => {
    expect(servers.seen.length).toBeGreaterThan(0);
    for (const request of servers.seen) {
      expect(request.correlationId).toMatch(/^cor_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
      expect(request.workspaceId).toBe("65f0c0ffee0000000000abcd");
    }
    const ids = new Set(servers.seen.map((request) => request.correlationId));
    expect(ids.size).toBe(servers.seen.length);
  });

  it("AC-F016-2 a request the browser blocks fails with client.network_failed", async () => {
    const blocked = await call("getHealth", {}, `${servers.apiOrigin}/no-cors`);
    expect(blocked).toMatchObject({ ok: false, code: "client.network_failed", status: 0 });
  });
});
