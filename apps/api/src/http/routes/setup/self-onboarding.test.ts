// T-077: self-onboarding with minimal configuration (D-024): the setup code
// from the logs, the first admin claim that needs it, and the app origins.
import { SETUP_CLAIM_COOKIE_SECONDS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../fixtures/http.ts";
import { useSetupApi } from "./fixtures/setup-api.ts";
import { loggedCodes, setupFlow, type Answer } from "./fixtures/setup-flow.ts";

const api = useSetupApi();
const { saveWith, signInFirst, savedOrigins } = setupFlow(api);

describe("the setup code (D-024)", () => {
  it("AC-F009-3 D-024 without SETUP_TOKEN, the code the API wrote to its logs opens setup", async () => {
    const env = { ...api.workerEnv, SETUP_TOKEN: undefined };
    const request = (path: string, init: RequestInit = {}) =>
      api.app.request(`https://api.example.com${path}`, init, env);
    const verify = (token: string) =>
      request("/v1/setup/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
    const status = await request("/v1/setup/status");
    const statusText = await status.text();
    const code = loggedCodes(api.logs)[0] ?? "";
    expect(code).not.toBe("");
    expect(statusText).not.toContain(code);
    expect(JSON.parse(statusText)).toMatchObject({ access: "setup_code", vaultReady: true });

    const wrong = await verify("AAAAA-BBBBB-CCCCC-DDDDD");
    expect(wrong.status).toBe(401);
    expect((await errorOf(wrong)).code).toBe("setup.invalid_token");
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const right = await verify(code.toLowerCase());
    expect(right.status).toBe(200);
    expect((await right.json<Answer>()).setup).toMatchObject({ access: "setup_code" });
    const cookie = right.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("__Host-ce_setup=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain(`Max-Age=${SETUP_CLAIM_COOKIE_SECONDS}`);
    await request("/v1/setup/status");
    expect(loggedCodes(api.logs)).toEqual([code]);
  });

  it("AC-F009-3 D-024 a person who signed in without the code becomes admin by entering it while signed in", async () => {
    await saveWith(api.setupToken);
    const { userId, admin } = await signInFirst("owner@example.com", null);
    expect(admin).toBe(false);
    const claimed = await api.post("/v1/setup/verify", { token: api.setupToken }, userId);
    expect(claimed.status).toBe(200);
    expect(await claimed.json<Answer>()).toMatchObject({
      setup: { adminClaimed: true, tokenAccepted: false },
      via: "admin",
    });
    const { admin: late } = await signInFirst("late@example.com");
    expect(late).toBe(false);
  });
});

describe("the app origins (D-024)", () => {
  const put = (origins: string[], origin = "https://app.example.com", user: string | null = null) =>
    api.call("/v1/setup/app-origins", user, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ token: api.setupToken, origins }),
    });
  const noVariables = () => ({
    ...api.workerEnv,
    API_BASE_URL: undefined,
    APP_ORIGINS: undefined,
  });
  const preflight = (origin: string) =>
    api.app.request(
      "https://api.example.com/v1/setup/verify",
      { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST" } },
      noVariables(),
    );

  it("AC-F007-4 D-024 with no variables the app's own domain may call; saved origins replace that default", async () => {
    expect(
      (await preflight("https://app.example.com")).headers.get("Access-Control-Allow-Origin"),
    ).toBe("https://app.example.com");
    expect(
      (await preflight("https://other.example.com")).headers.get("Access-Control-Allow-Origin"),
    ).toBe("https://other.example.com");
    const saved = await put(["https://app.example.com/"]);
    expect(saved.status).toBe(200);
    expect((await saved.json<Answer>()).setup.appOrigins).toEqual({
      source: "variable",
      origins: ["https://app.example.com", "https://console.example.com"],
      site: null,
    });
    expect(
      (await preflight("https://app.example.com")).headers.get("Access-Control-Allow-Origin"),
    ).toBe("https://app.example.com");
    expect(
      (await preflight("https://other.example.com")).headers.get("Access-Control-Allow-Origin"),
    ).toBeNull();
  });

  it("AC-F007-4 D-024 refuses origins off the API's domain, and a list that would lock this page out", async () => {
    const offSite = await put([
      "https://app.example.com",
      "https://app.elsewhere.org",
      "http://app.example.com",
    ]);
    expect(offSite.status).toBe(422);
    expect(await errorOf(offSite)).toMatchObject({
      code: "setup.app_origins_invalid",
      details: { origins: ["https://app.elsewhere.org", "http://app.example.com"] },
    });
    const lockout = await put(["https://console.example.com"], "https://app.example.com");
    expect(lockout.status).toBe(422);
    expect((await errorOf(lockout)).code).toBe("setup.app_origins_exclude_caller");
    const wrongCode = await api.call("/v1/setup/app-origins", null, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "nope", origins: [] }),
    });
    expect(wrongCode.status).toBe(401);
  });

  it("CR-139 the first admin's sign-in pins their origin as the app's only origin", async () => {
    await saveWith(api.setupToken);
    expect((await put([])).status).toBe(200);
    expect(await savedOrigins()).toEqual([]);
    const first = await signInFirst("first@example.com", api.setupToken, "https://app.example.com");
    expect(first.admin).toBe(true);
    expect(await savedOrigins()).toEqual(["https://app.example.com"]);
    // Later sign-ins never replace what is saved.
    await signInFirst("second@example.com", api.setupToken, "https://other.example.com");
    expect(await savedOrigins()).toEqual(["https://app.example.com"]);
  });

  it("AC-F007-3 D-024 after setup, /config.json and CORS work with no variable set", async () => {
    await saveWith(api.setupToken);
    const response = await api.app.request(
      "https://api.example.com/config.json",
      { headers: { Origin: "https://app.example.com" } },
      noVariables(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://app.example.com");
    expect(await response.json()).toEqual({
      apiBaseUrl: "https://api.example.com",
      buildbase: {
        serverUrl: api.credentials().serverUrl,
        orgId: api.fake.config.orgId,
        clientId: api.fake.config.clientId,
      },
    });
  });
});
