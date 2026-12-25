// T-008: runtime config parsing and the registrable-domain check behind CORS
// (AC-F007-3, AC-F007-4). T-077: the variables became optional overrides (D-024).
import { DEFAULT_BUILDBASE_SERVER_URL } from "@ce/core/deployment";
import { describe, expect, it } from "vitest";
import {
  allowsOrigin,
  derivedOriginPolicy,
  readRuntimeConfig,
  registrableDomain,
  sameSite,
} from "./index.ts";

const VALID = {
  API_BASE_URL: "https://api.example.com",
  APP_ORIGINS: "https://app.example.com",
  BUILDBASE_ORG_ID: "0123456789abcdef01234567",
  BUILDBASE_CLIENT_ID: "client_test",
};

describe("registrable domains", () => {
  it("AC-F007-4 groups hosts by registrable domain, knowing workers.dev is a public suffix", () => {
    expect(registrableDomain("api.example.com")).toBe("example.com");
    expect(registrableDomain("App.Example.COM.")).toBe("example.com");
    expect(registrableDomain("zorli-api.zorli.workers.dev")).toBe("zorli.workers.dev");
    expect(registrableDomain("api.shop.co.uk")).toBe("shop.co.uk");
    expect(registrableDomain("localhost")).toBe("localhost");
    expect(registrableDomain("127.0.0.1")).toBe("127.0.0.1");
    expect(sameSite("app.example.com", "api.example.com")).toBe(true);
    expect(sameSite("a.zorli.workers.dev", "b.other.workers.dev")).toBe(false);
    expect(sameSite("app.example.com", "example.com.evil.org")).toBe(false);
  });

  it("AC-F007-4 D-024 never widens a site to a public second level under a country domain", () => {
    expect(registrableDomain("api.shop.co.kr")).toBe("shop.co.kr");
    expect(registrableDomain("api.tienda.com.mx")).toBe("tienda.com.mx");
    expect(registrableDomain("shop.co.kr")).toBe("shop.co.kr");
    expect(registrableDomain("api.example.io")).toBe("example.io");
    expect(sameSite("app.shop.co.kr", "api.other.co.kr")).toBe(false);
  });
});

describe("runtime config", () => {
  it("AC-F007-3 reads the API base URL, app origins and BuildBase public ids", () => {
    const result = readRuntimeConfig({
      ...VALID,
      API_BASE_URL: "https://api.example.com/",
      APP_ORIGINS: " https://app.example.com ,https://app.example.com, https://console.example.com",
    });
    expect(result).toEqual({
      ok: true,
      config: {
        apiBaseUrl: "https://api.example.com",
        appOrigins: ["https://app.example.com", "https://console.example.com"],
        appOriginPolicy: {
          source: "variable",
          origins: ["https://app.example.com", "https://console.example.com"],
          site: null,
        },
        buildbase: {
          serverUrl: DEFAULT_BUILDBASE_SERVER_URL,
          orgId: VALID.BUILDBASE_ORG_ID,
          clientId: VALID.BUILDBASE_CLIENT_ID,
        },
      },
    });
  });

  it("AC-F015-2 serves the BuildBase API the ids belong to, without a trailing slash", () => {
    const result = readRuntimeConfig(VALID, "http://127.0.0.1:8790/");
    expect(result.ok && result.config.buildbase.serverUrl).toBe("http://127.0.0.1:8790");
  });

  it("AC-F009-1 keeps the app origins when only BuildBase's ids are missing, as before setup", () => {
    const deployment = { API_BASE_URL: VALID.API_BASE_URL, APP_ORIGINS: VALID.APP_ORIGINS };
    expect(readRuntimeConfig(deployment)).toEqual({
      ok: false,
      missing: ["BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
      appOrigins: ["https://app.example.com"],
      appOriginPolicy: { source: "variable", origins: ["https://app.example.com"], site: null },
    });
    expect(readRuntimeConfig({ ...deployment, APP_ORIGINS: "https://app.example.org" })).toEqual({
      ok: false,
      missing: ["APP_ORIGINS", "BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
    });
  });

  it("AC-F007-3 names every missing or invalid variable", () => {
    expect(readRuntimeConfig({})).toEqual({
      ok: false,
      missing: ["API_BASE_URL", "BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
    });
    expect(
      readRuntimeConfig({ ...VALID, API_BASE_URL: "  " }, DEFAULT_BUILDBASE_SERVER_URL),
    ).toEqual({ ok: false, missing: ["API_BASE_URL"] });
    expect(readRuntimeConfig({ ...VALID, API_BASE_URL: "https://api.example.com/v1" })).toEqual({
      ok: false,
      missing: ["API_BASE_URL"],
    });
  });

  it("AC-F007-4 refuses app origins that are not plain https origins on the API's registrable domain", () => {
    for (const origins of [
      "https://app.example.org",
      "http://app.example.com",
      "https://app.example.com/path",
      "app.example.com",
      " , ",
    ])
      expect(readRuntimeConfig({ ...VALID, APP_ORIGINS: origins }), origins).toEqual({
        ok: false,
        missing: ["APP_ORIGINS"],
      });
  });

  it("AC-F007-4 allows plain http only between local hosts, for development", () => {
    const result = readRuntimeConfig({
      ...VALID,
      API_BASE_URL: "http://localhost:8787",
      APP_ORIGINS: "http://localhost:5173",
    });
    expect(result.ok).toBe(true);
  });

  it("AC-F007-3 D-024 without API_BASE_URL the API's base URL is the origin the request reached", () => {
    const result = readRuntimeConfig(
      { BUILDBASE_ORG_ID: VALID.BUILDBASE_ORG_ID, BUILDBASE_CLIENT_ID: VALID.BUILDBASE_CLIENT_ID },
      DEFAULT_BUILDBASE_SERVER_URL,
      { requestUrl: "https://zorli-api.zorli.workers.dev/config.json?x=1" },
    );
    expect(result.ok && result.config.apiBaseUrl).toBe("https://zorli-api.zorli.workers.dev");
    const override = readRuntimeConfig(VALID, DEFAULT_BUILDBASE_SERVER_URL, {
      requestUrl: "https://elsewhere.example.com/config.json",
    });
    expect(override.ok && override.config.apiBaseUrl).toBe("https://api.example.com");
    const plainHttp = readRuntimeConfig({}, DEFAULT_BUILDBASE_SERVER_URL, {
      requestUrl: "http://api.example.com/config.json",
    });
    expect(plainHttp.ok ? [] : plainHttp.missing).toContain("API_BASE_URL");
  });

  it("AC-F007-4 D-024 app origins: APP_ORIGINS overrides setup's saved list, which overrides the derived default", () => {
    const context = {
      requestUrl: "https://api.example.com/v1/x",
      savedAppOrigins: ["https://app.example.com"],
    };
    const ids = {
      BUILDBASE_ORG_ID: VALID.BUILDBASE_ORG_ID,
      BUILDBASE_CLIENT_ID: VALID.BUILDBASE_CLIENT_ID,
    };
    const policyOf = (vars: Record<string, string>, ctx: object) => {
      const result = readRuntimeConfig(vars, DEFAULT_BUILDBASE_SERVER_URL, ctx);
      return result.ok ? result.config.appOriginPolicy : null;
    };
    expect(policyOf({ ...ids, APP_ORIGINS: "https://console.example.com" }, context)).toEqual({
      source: "variable",
      origins: ["https://console.example.com"],
      site: null,
    });
    expect(policyOf(ids, context)).toEqual({
      source: "settings",
      origins: ["https://app.example.com"],
      site: null,
    });
    expect(policyOf(ids, { requestUrl: context.requestUrl })).toEqual({
      source: "derived",
      origins: [],
      site: "example.com",
    });
    const offSite = readRuntimeConfig(ids, DEFAULT_BUILDBASE_SERVER_URL, {
      ...context,
      savedAppOrigins: ["https://app.example.org"],
    });
    expect(offSite).toEqual({ ok: false, missing: ["APP_ORIGINS"] });
  });

  it("AC-F007-4 CR-188 APP_ORIGINS may name the app of each address the API answers on, and each allows only its own", () => {
    const vars = {
      BUILDBASE_ORG_ID: VALID.BUILDBASE_ORG_ID,
      BUILDBASE_CLIENT_ID: VALID.BUILDBASE_CLIENT_ID,
      APP_ORIGINS: "https://example.com,https://mail-app.you.workers.dev",
    };
    const originsAt = (requestUrl: string, more: Record<string, string> = {}) => {
      const result = readRuntimeConfig({ ...vars, ...more }, DEFAULT_BUILDBASE_SERVER_URL, {
        requestUrl,
        savedAppOrigins: ["https://mail-app.you.workers.dev"],
      });
      return result.ok ? result.config.appOrigins : result.missing;
    };
    expect(originsAt("https://api.example.com/v1/x")).toEqual(["https://example.com"]);
    expect(originsAt("https://mail-api.you.workers.dev/v1/x")).toEqual([
      "https://mail-app.you.workers.dev",
    ]);
    expect(originsAt("https://api.elsewhere.net/v1/x")).toEqual(["APP_ORIGINS"]);
    // One fixed address: an origin on another site is still refused.
    expect(
      originsAt("https://api.example.com/v1/x", { API_BASE_URL: "https://api.example.com" }),
    ).toEqual(["APP_ORIGINS"]);
  });

  it("AC-F007-4 D-024 the derived default allows only https origins on the API's own registrable domain", () => {
    const workers = derivedOriginPolicy("https://zorli-api.zorli.workers.dev");
    expect(allowsOrigin(workers, "https://zorli-app.zorli.workers.dev")).toBe(true);
    for (const origin of [
      "https://zorli-app.someone.workers.dev",
      "http://zorli-app.zorli.workers.dev",
      "https://zorli.workers.dev.evil.org",
      "https://zorli-app.zorli.workers.dev/path",
      "null",
    ])
      expect(allowsOrigin(workers, origin), origin).toBe(false);
    const custom = derivedOriginPolicy("https://api.shop.co.kr");
    expect(allowsOrigin(custom, "https://app.shop.co.kr")).toBe(true);
    expect(allowsOrigin(custom, "https://app.other.co.kr")).toBe(false);
    const local = derivedOriginPolicy("http://localhost:8787");
    expect(allowsOrigin(local, "http://localhost:5173")).toBe(true);
    expect(allowsOrigin(local, "http://127.0.0.1:5173")).toBe(false);
    expect(allowsOrigin(local, "https://localhost.evil.org")).toBe(false);
  });
});
