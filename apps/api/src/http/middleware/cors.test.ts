// T-008: CORS allows only configured app origins on the API's registrable
// domain, with credentials (AC-F007-4). T-077: with no variables, a default
// derived from the API's address (D-024).
import { CORS_PREFLIGHT_CACHE_SECONDS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { API_ORIGIN, APP_ORIGIN, CONFIGURED, get, testApp } from "../fixtures/http.ts";
import { CORRELATION_HEADER } from "./correlation.ts";
import { IDEMPOTENCY_HEADER, REPLAYED_HEADER } from "./idempotency.ts";

function preflight(origin: string, env: object = CONFIGURED) {
  const { app } = testApp();
  return app.request(
    `${API_ORIGIN}/config.json`,
    {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": `content-type, ${CORRELATION_HEADER}`,
      },
    },
    env,
  );
}

describe("CORS", () => {
  it("AC-F007-4 a configured app origin may call the API with credentials", async () => {
    const { app } = testApp();
    const response = await get(app, "/health", { Origin: APP_ORIGIN });
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(APP_ORIGIN);
    expect(response.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain(CORRELATION_HEADER);
    expect(response.headers.get("Vary")).toContain("Origin");
  });

  it("AC-F007-4 every configured origin is allowed, and a preflight from one is answered", async () => {
    const response = await preflight("https://console.example.com");
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://console.example.com");
    expect(response.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain(CORRELATION_HEADER);
  });

  it("CR-123 the app may send Idempotency-Key on a create and read whether it was replayed", async () => {
    const answer = await preflight(APP_ORIGIN);
    expect(answer.headers.get("Access-Control-Allow-Headers")).toContain(IDEMPOTENCY_HEADER);
    const { app } = testApp();
    const response = await get(app, "/health", { Origin: APP_ORIGIN });
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain(REPLAYED_HEADER);
  });

  it("CR-123 PERF-4 a browser may reuse an allowed preflight's answer instead of asking again", async () => {
    const response = await preflight("https://console.example.com");
    expect(response.headers.get("Access-Control-Max-Age")).toBe(
      String(CORS_PREFLIGHT_CACHE_SECONDS),
    );
  });

  it("AC-F007-4 an origin that is not configured gets no CORS headers, even on the same domain", async () => {
    const { app } = testApp();
    for (const origin of [
      "https://evil.example.org",
      "https://other.example.com",
      "http://app.example.com",
      "https://app.example.com.evil.org",
      "null",
    ]) {
      const response = await get(app, "/health", { Origin: origin });
      expect(response.headers.get("Access-Control-Allow-Origin"), origin).toBeNull();
      expect(response.headers.get("Access-Control-Allow-Credentials"), origin).toBeNull();
      const pre = await preflight(origin);
      expect(pre.headers.get("Access-Control-Allow-Origin"), origin).toBeNull();
      expect(pre.headers.get("Access-Control-Allow-Methods"), origin).toBeNull();
    }
  });

  it("AC-F007-4 an app origin on another registrable domain makes the config invalid, so no origin is allowed", async () => {
    const env = { ...CONFIGURED, APP_ORIGINS: `${APP_ORIGIN},https://app.elsewhere.net` };
    const response = await preflight(APP_ORIGIN, env);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("AC-F007-4 on workers.dev the app and API Workers of one account subdomain are one site", async () => {
    const env = {
      ...CONFIGURED,
      API_BASE_URL: "https://coldmailer-api.zorli.workers.dev",
      APP_ORIGINS: "https://coldmailer-app.zorli.workers.dev",
    };
    const allowed = await preflight("https://coldmailer-app.zorli.workers.dev", env);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://coldmailer-app.zorli.workers.dev",
    );
    const otherAccount = {
      ...env,
      APP_ORIGINS: "https://coldmailer-app.zorli.workers.dev,https://app.someone.workers.dev",
    };
    const refused = await preflight("https://coldmailer-app.zorli.workers.dev", otherAccount);
    expect(refused.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("AC-F007-4 without a usable runtime config no origin is allowed", async () => {
    const { app } = testApp();
    const response = await app.request(
      "http://api.example.com/health",
      { headers: { Origin: "http://app.example.com" } },
      {},
    );
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("AC-F007-4 D-024 with no variables set, only https origins on the API's own domain may call it", async () => {
    const allowed = await preflight(APP_ORIGIN, {});
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(APP_ORIGIN);
    expect(allowed.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    for (const origin of [
      "https://evil.example.org",
      "http://app.example.com",
      "https://app.example.com.evil.org",
      "null",
    ]) {
      const refused = await preflight(origin, {});
      expect(refused.headers.get("Access-Control-Allow-Origin"), origin).toBeNull();
    }
  });

  it("AC-F009-1 before setup, with only BuildBase's ids missing, the app origins may still call the API", async () => {
    const beforeSetup = {
      API_BASE_URL: CONFIGURED.API_BASE_URL,
      APP_ORIGINS: CONFIGURED.APP_ORIGINS,
    };
    const pre = await preflight(APP_ORIGIN, beforeSetup);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe(APP_ORIGIN);
    const { app } = testApp();
    const config = await get(app, "/config.json", { Origin: APP_ORIGIN }, beforeSetup);
    expect(config.status).toBe(503);
    expect(config.headers.get("Access-Control-Allow-Origin")).toBe(APP_ORIGIN);
    expect(config.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    const other = await get(
      app,
      "/config.json",
      { Origin: "https://evil.example.org" },
      beforeSetup,
    );
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
