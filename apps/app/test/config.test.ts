// T-019: the app's /config.json, from the App Worker or the dev server to
// the start-up loader (AC-F015-1, AC-F015-2).
import { siblingOrigin } from "@ce/core/deployment";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { isApiError } from "@ce/client";
import { describe, expect, it, vi } from "vitest";
import worker from "../worker/index.ts";
import { apiOrigin, appConfigAnswer } from "../worker/app-config.ts";
import { loadAppConfig } from "../src/lib/app-config.ts";

const APP_DIR = join(import.meta.dirname, "..");

describe("the App Worker", () => {
  it("AC-F015-2 answers /config.json with the API's address from its variable, never cached", async () => {
    const response = appConfigAnswer("https://zorli-api.zorli.workers.dev/");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    expect(await response.json()).toEqual({
      apiBaseUrl: "https://zorli-api.zorli.workers.dev",
    });
  });

  it("AC-F015-2 answers 503 naming API_BASE_URL, never its value, when it is missing or not an origin", async () => {
    for (const value of [
      undefined,
      "",
      "ftp://api.example.com",
      "http://api.example.com",
      "https://api.example.com/v1",
    ]) {
      const response = appConfigAnswer(value);
      expect(response.status, String(value)).toBe(503);
      const body = (await response.json()) as { error: { code: string; details: unknown } };
      expect(body.error.code).toBe("config.not_configured");
      expect(body.error.details).toEqual({ missing: ["API_BASE_URL"] });
      expect(JSON.stringify(body)).not.toContain("api.example.com");
    }
    expect(apiOrigin("http://localhost:8787")).toBe("http://localhost:8787");
  });

  it("AC-F015-2 D-024 without API_BASE_URL finds the sibling API Worker on the same subdomain or domain", async () => {
    for (const [app, api] of [
      ["https://zorli-app.zorli.workers.dev/config.json", "https://zorli-api.zorli.workers.dev"],
      ["https://app.example.com/config.json", "https://api.example.com"],
      ["https://app-staging.example.com/", "https://api-staging.example.com"],
      ["https://example.com/config.json", "https://api.example.com"],
    ] as const) {
      const response = appConfigAnswer(undefined, app);
      expect(response.status, app).toBe(200);
      expect(await response.json()).toEqual({ apiBaseUrl: api });
      expect(siblingOrigin(app, "app")).toBe(api);
    }
    for (const app of [
      "https://mail.example.com/",
      "http://app.example.com/",
      "http://localhost:5173/",
      "https://app.example.com:8443/",
      "https://app/",
    ])
      expect(siblingOrigin(app, "app"), app).toBeNull();
    const env = { ASSETS: { fetch: vi.fn() } };
    const derived = await worker.fetch(
      new Request("https://zorli-app.zorli.workers.dev/config.json"),
      env,
    );
    expect(await derived.json()).toEqual({
      apiBaseUrl: "https://zorli-api.zorli.workers.dev",
    });
    const override = appConfigAnswer(" https://backend.example.com ", "https://app.example.com/");
    expect(await override.json()).toEqual({ apiBaseUrl: "https://backend.example.com" });
    expect(appConfigAnswer("not a url", "https://app.example.com/").status).toBe(503);
  });

  it("AC-F015-1 runs only for /config.json; every other path is a static file or the SPA fallback", async () => {
    const assets = vi.fn(() => Promise.resolve(new Response("<!doctype html>")));
    const env = { API_BASE_URL: "https://api.example.com", ASSETS: { fetch: assets } };
    const config = await worker.fetch(new Request("https://app.example.com/config.json"), env);
    expect(await config.json()).toEqual({ apiBaseUrl: "https://api.example.com" });
    expect(assets).not.toHaveBeenCalled();
    await worker.fetch(new Request("https://app.example.com/companies/co_1"), env);
    expect(assets).toHaveBeenCalledOnce();
  });

  it("AC-F015-1 wrangler.jsonc serves dist/ as static assets in single-page-app mode", () => {
    const text = readFileSync(join(APP_DIR, "wrangler.jsonc"), "utf8");
    const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, "")) as {
      assets: { directory: string; not_found_handling: string; run_worker_first: string[] };
    };
    expect(config.assets).toMatchObject({
      directory: "./dist",
      not_found_handling: "single-page-application",
      run_worker_first: ["/config.json"],
    });
  });

  it("AC-F015-2 no deployment value is written into the app's code or build config", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? files(path) : [path];
      });
    const sources = [
      ...files(join(APP_DIR, "src")),
      join(APP_DIR, "vite.config.ts"),
      join(APP_DIR, "index.html"),
    ];
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/workers\.dev|import\.meta\.env\.VITE_|[0-9a-f]{24}/);
    }
  });
});

describe("loading the app's config", () => {
  it("AC-F015-2 reads /config.json from the app's own origin", async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ apiBaseUrl: "https://api.example.com/" }))),
    );
    expect(await loadAppConfig(fetch)).toEqual({ apiBaseUrl: "https://api.example.com" });
    expect(fetch).toHaveBeenCalledWith("/config.json", { cache: "no-store" });
  });

  it("CL-CODE-05 turns every failure into an ApiError with a code", async () => {
    const answers: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError("offline")),
      () => Promise.resolve(appConfigAnswer(undefined)),
      () => Promise.resolve(new Response("<html>")),
      () => Promise.resolve(new Response(JSON.stringify({ api: "x" }))),
    ];
    const codes: string[] = [];
    for (const answer of answers) {
      const error: unknown = await loadAppConfig(answer).catch((caught: unknown) => caught);
      if (isApiError(error)) codes.push(error.code);
    }
    expect(codes).toEqual([
      "client.network_failed",
      "config.not_configured",
      "client.unexpected_response",
      "client.unexpected_response",
    ]);
  });
});
