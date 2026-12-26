// CR-144 (audit finding S3): the REST API's rate limits. A scripted limiter
// stands in for Cloudflare's binding; fake values only.
import {
  API_RATE_LIMIT_PERIOD_SECONDS,
  PUBLIC_RATE_LIMIT_PERIOD_SECONDS,
} from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { CONFIGURED, errorOf, get, testApp } from "../fixtures/http.ts";
import { RATE_LIMITERS } from "../../config/index.ts";

/** A limiter that lets `allowed` requests through per key, and records the keys. */
function scripted(allowed: number) {
  const seen: string[] = [];
  const counts = new Map<string, number>();
  const limiter: RateLimit = {
    limit: ({ key }) => {
      seen.push(key);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return Promise.resolve({ success: count <= allowed });
    },
  };
  return { limiter, seen };
}

const IP = { "CF-Connecting-IP": "203.0.113.7" };

describe("REST API rate limits (CR-144)", () => {
  it("CR-144 a public route that checks a code is limited per IP address, with Retry-After", async () => {
    const { app } = testApp();
    const { limiter, seen } = scripted(1);
    const env = { ...CONFIGURED, [RATE_LIMITERS.public]: limiter };
    expect((await get(app, "/health", IP, env)).status).toBe(200);
    const limited = await get(app, "/health", IP, env);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe(String(PUBLIC_RATE_LIMIT_PERIOD_SECONDS));
    expect(await errorOf(limited)).toMatchObject({ code: "http.rate_limited" });
    expect(seen).toEqual(["ip:203.0.113.7", "ip:203.0.113.7"]);
  });

  it("CR-144 other routes are limited per caller: an API key by a hash of the whole key, never its secret", async () => {
    const { app } = testApp();
    const { limiter, seen } = scripted(0);
    const env = { ...CONFIGURED, [RATE_LIMITERS.api]: limiter };
    const secret = "fake-secret-value";
    const limited = await get(
      app,
      "/v1/offers",
      { ...IP, Authorization: `Bearer cmk.ws_fake.key_fake.${secret}` },
      env,
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe(String(API_RATE_LIMIT_PERIOD_SECONDS));
    expect(seen[0]).toMatch(/^bearer:[0-9a-f]{64}$/);
    expect(seen.join()).not.toContain(secret);
    // CR-223: a wrong secret with the same key id is counted apart, so a stranger who knows
    // the id cannot use up the key's own allowance.
    const guessed = { ...IP, Authorization: "Bearer cmk.ws_fake.key_fake.fake-wrong-secret" };
    await get(app, "/v1/offers", guessed, env);
    expect(seen[1]).toMatch(/^bearer:[0-9a-f]{64}$/);
    expect(seen[1]).not.toBe(seen[0]);
  });

  it("CR-144 a session is counted by a hash of its cookie, and a stranger by IP address", async () => {
    const { app } = testApp();
    const { limiter, seen } = scripted(10);
    const env = { ...CONFIGURED, [RATE_LIMITERS.api]: limiter };
    await get(app, "/v1/offers", { ...IP, Cookie: "__Host-ce_session=fake-session" }, env);
    await get(app, "/v1/offers", IP, env);
    expect(seen[0]).toMatch(/^session:[0-9a-f]{64}$/);
    expect(seen[0]).not.toContain("fake-session");
    expect(seen[1]).toBe("ip:203.0.113.7");
  });

  it("CR-144 webhooks, unsubscribe pages and MCP are not counted, and a missing binding lets requests pass", async () => {
    const { app } = testApp();
    const { limiter, seen } = scripted(0);
    const env = {
      ...CONFIGURED,
      [RATE_LIMITERS.api]: limiter,
      [RATE_LIMITERS.public]: limiter,
    };
    for (const path of ["/v1/webhooks/gmail/x", "/u/token", "/mcp", "/config.json"])
      expect((await get(app, path, IP, env)).status).not.toBe(429);
    expect(seen).toEqual([]);
    expect((await get(app, "/health", IP)).status).toBe(200);
    // Outside Cloudflare (no CF-Connecting-IP) a stranger has nothing to be counted by.
    expect((await get(app, "/health", {}, env)).status).toBe(200);
  });
});
