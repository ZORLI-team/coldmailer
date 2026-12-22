// T-008: GET /health and GET /config.json on the deployed Worker's app (AC-F007-3).
import { DEFAULT_BUILDBASE_SERVER_URL } from "@ce/core/deployment";
import { describe, expect, it } from "vitest";
import app from "../../../index.ts";
import { type RuntimeConfigSource } from "../../../config/index.ts";
import { CONFIGURED, errorOf, FAKE_SECRETS, get, testApp } from "../../fixtures/http.ts";

describe("platform routes", () => {
  it("GET /health answers ok without any configuration", async () => {
    const response = await get(app, "/health", {}, {});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("AC-F007-3 GET /config.json returns the API base URL and BuildBase public ids", async () => {
    const response = await get(
      app,
      "/config.json",
      {},
      { ...CONFIGURED, API_BASE_URL: "https://api.example.com/" },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    expect(await response.json()).toEqual({
      apiBaseUrl: "https://api.example.com",
      buildbase: {
        serverUrl: DEFAULT_BUILDBASE_SERVER_URL,
        orgId: CONFIGURED.BUILDBASE_ORG_ID,
        clientId: CONFIGURED.BUILDBASE_CLIENT_ID,
      },
    });
  });

  it("AC-F007-3 GET /config.json never returns a secret, whatever the Worker holds", async () => {
    const response = await get(app, "/config.json", {}, { ...CONFIGURED, ...FAKE_SECRETS });
    const text = await response.text();
    for (const [name, value] of Object.entries(FAKE_SECRETS)) {
      expect(text, name).not.toContain(value);
      expect(text, name).not.toContain(name);
    }
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual(["apiBaseUrl", "buildbase"]);
  });

  it("AC-F007-3 GET /config.json reads its values from the configured source, not the build", async () => {
    const source: RuntimeConfigSource = () =>
      Promise.resolve({
        ok: true,
        config: {
          apiBaseUrl: "https://api.customer.example",
          appOrigins: ["https://app.customer.example"],
          appOriginPolicy: {
            source: "variable",
            origins: ["https://app.customer.example"],
            site: null,
          },
          buildbase: {
            serverUrl: "https://buildbase.customer.example",
            orgId: "fedcba9876543210fedcba98",
            clientId: "client_customer",
          },
        },
      });
    const { app: custom } = testApp({ configSource: source });
    const response = await get(custom, "/config.json", {}, {});
    expect(await response.json()).toEqual({
      apiBaseUrl: "https://api.customer.example",
      buildbase: {
        serverUrl: "https://buildbase.customer.example",
        orgId: "fedcba9876543210fedcba98",
        clientId: "client_customer",
      },
    });
  });

  it("AC-F007-3 GET /config.json answers 503 naming the missing or invalid variables, never values", async () => {
    const env = {
      API_BASE_URL: CONFIGURED.API_BASE_URL,
      APP_ORIGINS: "https://app.elsewhere.org",
      BUILDBASE_ORG_ID: "not-an-id",
      ...FAKE_SECRETS,
    };
    const response = await get(app, "/config.json", {}, env);
    expect(response.status).toBe(503);
    const error = await errorOf(response);
    expect(error.code).toBe("config.not_configured");
    expect(error.details).toEqual({
      missing: ["APP_ORIGINS", "BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
    });
    expect(JSON.stringify(error)).not.toContain("not-an-id");
    expect(JSON.stringify(error)).not.toContain("elsewhere");
  });

  it("AC-F007-3 D-024 GET /config.json needs no API_BASE_URL or APP_ORIGINS: the base URL is the request's origin", async () => {
    const ids = {
      BUILDBASE_ORG_ID: CONFIGURED.BUILDBASE_ORG_ID,
      BUILDBASE_CLIENT_ID: CONFIGURED.BUILDBASE_CLIENT_ID,
    };
    const response = await app.request("https://zorli-api.zorli.workers.dev/config.json", {}, ids);
    expect(response.status).toBe(200);
    expect((await response.json<{ apiBaseUrl: string }>()).apiBaseUrl).toBe(
      "https://zorli-api.zorli.workers.dev",
    );
    const fresh = await get(app, "/config.json", {}, {});
    expect(fresh.status).toBe(503);
    expect((await errorOf(fresh)).code).toBe("setup.required");
  });

  it("AC-F009-1 CR-117 GET /config.json before setup says setup is not finished and names the app's setup page, not variables", async () => {
    const fresh = await get(app, "/config.json", {}, {});
    expect(fresh.status).toBe(503);
    const error = await errorOf(fresh);
    expect(error.code).toBe("setup.required");
    expect(error.details).toEqual({ setupUrl: "https://app.example.com/setup" });
    expect(error.message).toBe(
      "Setup is not finished. Open https://app.example.com/setup to finish it: enter the setup code from the API Worker's logs and connect BuildBase.",
    );
    expect(JSON.stringify(error)).not.toContain("BUILDBASE_");
    // On workers.dev the app is the API's sibling Worker.
    const workers = await app.request("https://acme-mail-api.acme.workers.dev/config.json", {}, {});
    expect((await errorOf(workers)).details).toEqual({
      setupUrl: "https://acme-mail-app.acme.workers.dev/setup",
    });
    // An APP_ORIGINS override names the app's address itself.
    const named = await get(app, "/config.json", {}, { APP_ORIGINS: "https://mail.example.com" });
    expect((await errorOf(named)).details).toEqual({ setupUrl: "https://mail.example.com/setup" });
  });

  it("the T-004 spike routes are no longer served by the Worker", async () => {
    const response = await app.request(
      "https://api.example.com/spike/auth/verify",
      {
        method: "POST",
        body: "{}",
      },
      {},
    );
    expect(response.status).toBe(404);
  });
});
