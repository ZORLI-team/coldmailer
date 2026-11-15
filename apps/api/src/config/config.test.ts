// T-008: runtime config parsing and the registrable-domain check behind CORS
// (AC-F007-3, AC-F007-4).
import { describe, expect, it } from "vitest";
import {
  DEFAULT_BUILDBASE_SERVER_URL,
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
    expect(registrableDomain("coldmailer-api.zorli.workers.dev")).toBe("zorli.workers.dev");
    expect(registrableDomain("api.shop.co.uk")).toBe("shop.co.uk");
    expect(registrableDomain("localhost")).toBe("localhost");
    expect(registrableDomain("127.0.0.1")).toBe("127.0.0.1");
    expect(sameSite("app.example.com", "api.example.com")).toBe(true);
    expect(sameSite("a.zorli.workers.dev", "b.other.workers.dev")).toBe(false);
    expect(sameSite("app.example.com", "example.com.evil.org")).toBe(false);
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
    });
    expect(readRuntimeConfig({ ...deployment, APP_ORIGINS: "https://app.example.org" })).toEqual({
      ok: false,
      missing: ["APP_ORIGINS", "BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
    });
  });

  it("AC-F007-3 names every missing or invalid variable", () => {
    expect(readRuntimeConfig({})).toEqual({
      ok: false,
      missing: ["API_BASE_URL", "APP_ORIGINS", "BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"],
    });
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
});
