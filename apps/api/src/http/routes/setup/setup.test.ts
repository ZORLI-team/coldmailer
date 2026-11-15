// T-013: the first-run setup API and gate, end to end with a fake BuildBase (F-009).
import { createDatabase } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { BUILDBASE_CLIENT_SECRET, setupOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";
import { CONFIGURED, errorOf } from "../../fixtures/http.ts";
import { useSetupApi } from "./fixtures/setup-api.ts";
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";

const api = useSetupApi();

interface Answer {
  setup: {
    status: string;
    buildbase: { serverUrl: string; orgId: string; clientId: string } | null;
    adminClaimed: boolean;
    tokenAccepted: boolean;
    vault: { status: string };
  };
  via: string;
}

const saveWith = (token: string | undefined, user: string | null = null, overrides = {}) =>
  api.post(
    "/v1/setup/buildbase",
    {
      ...(token === undefined ? {} : { token }),
      buildbase: { ...api.credentials(), ...overrides },
    },
    user,
  );

/** The first sign-in, as T-014 will do it: the hosted page's code, the stored client secret, then the claim. */
async function signInFirst(email: string): Promise<{ userId: string; admin: boolean }> {
  const user = api.fake.addUser({ email });
  const vault = createVault({ db: createDatabase(env.DB), env: api.workerEnv });
  const secret = (await vault.forInstance().get(BUILDBASE_CLIENT_SECRET)).reveal();
  const exchange = await fetch(`${api.fake.baseUrl}/api/v1/auth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code: api.fake.issueSignInCode(user._id),
      orgId: api.fake.config.orgId,
      clientId: api.fake.config.clientId,
      clientSecret: secret,
    }),
  });
  expect(exchange.status).toBe(200);
  const setup = setupOf(
    api.workerEnv,
    createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  );
  return { userId: user._id, admin: await setup.claimFirstAdmin(user._id, newId("cor")) };
}

describe("the setup gate", () => {
  it("AC-F009-1 before setup, every route except setup and health answers 503 with a setup message", async () => {
    for (const [path, init] of [
      ["/v1/events", {}],
      ["/v1/settings/anything", {}],
      ["/v1/dead-letters/evt_x:handler/replay", { method: "POST" }],
    ] as const) {
      for (const user of [null, "usr_someone"]) {
        const response = await api.call(path, user, init);
        expect(response.status, path).toBe(503);
        const error = await errorOf(response);
        expect(error.code).toBe("setup.required");
        expect(error.message).toMatch(/setup/i);
      }
    }
  });

  it("AC-F009-1 health, the app's config, the API document and setup stay open; unknown paths 404", async () => {
    expect((await api.call("/health", null)).status).toBe(200);
    expect((await api.call("/config.json", null)).status).toBe(200);
    expect((await api.call("/openapi.json", null)).status).toBe(200);
    const verify = await api.post("/v1/setup/verify", { token: api.setupToken });
    expect(verify.status).toBe(200);
    expect((await api.call("/v1/nothing-here", null)).status).toBe(404);
  });

  it("AC-F009-1 once BuildBase details are saved, the other routes answer as usual", async () => {
    expect((await saveWith(api.setupToken)).status).toBe(200);
    const response = await api.call("/v1/events", null);
    expect(response.status).toBe(401);
    expect((await errorOf(response)).code).toBe("auth.signed_out");
  });
});

describe("POST /v1/setup/verify", () => {
  it("AC-F009-3 checks the setup token and answers where setup stands", async () => {
    const response = await api.post("/v1/setup/verify", { token: api.setupToken });
    expect(await response.json<Answer>()).toEqual({
      setup: {
        status: "required",
        buildbase: null,
        adminClaimed: false,
        tokenAccepted: true,
        vault: { status: "ok", dataKeys: "none" },
      },
      via: "token",
    });
    const wrong = await api.post("/v1/setup/verify", { token: "not-the-token" });
    expect(wrong.status).toBe(401);
    expect((await errorOf(wrong)).code).toBe("setup.invalid_token");
    const none = await api.post("/v1/setup/verify", {});
    expect(none.status).toBe(401);
    expect((await errorOf(none)).code).toBe("auth.signed_out");
  });

  it("AC-F009-3 answers 503 naming SETUP_TOKEN when the Worker has none", async () => {
    const response = await api.app.request(
      "https://api.example.com/v1/setup/verify",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"token":"x"}' },
      { ...api.workerEnv, SETUP_TOKEN: undefined },
    );
    expect(response.status).toBe(503);
    const error = await errorOf(response);
    expect(error.code).toBe("setup.token_not_configured");
    expect(error.message).toContain("SETUP_TOKEN");
  });

  it("AC-F009-2 reports a vault that MASTER_KEY cannot open, so the page can say what to fix", async () => {
    const response = await api.app.request(
      "https://api.example.com/v1/setup/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: api.setupToken }),
      },
      { ...api.workerEnv, MASTER_KEY: "too-short" },
    );
    const answer = await response.json<Answer>();
    expect(answer.setup.vault).toMatchObject({ status: "error", code: "vault.master_key_invalid" });
  });
});

describe("POST /v1/setup/buildbase", () => {
  it("AC-F009-2 tests the credentials with a token exchange before saving them to the vault", async () => {
    const exchanges = api.fake.requestsTo("/api/v1/auth/service-session").length;
    const refused = await saveWith(api.setupToken, null, {
      apiToken: `${api.fake.config.orgId}:wrong`,
    });
    expect(refused.status).toBe(422);
    expect(await errorOf(refused)).toMatchObject({
      code: "setup.credentials_refused",
      details: { fields: ["apiToken"] },
    });
    expect(api.fake.requestsTo("/api/v1/auth/service-session")).toHaveLength(exchanges + 1);
    expect((await api.call("/v1/events", null)).status).toBe(503);

    const saved = await saveWith(api.setupToken);
    expect(saved.status).toBe(200);
    const text = await saved.text();
    const answer = JSON.parse(text) as Answer;
    expect(answer.setup).toMatchObject({
      status: "complete",
      buildbase: { serverUrl: "https://buildbase.test", clientId: api.fake.config.clientId },
      vault: { status: "ok", dataKeys: "verified" },
    });
    expect(text).not.toContain(api.fake.config.clientSecret);
    expect(text).not.toContain("fake-api-secret");
    expect(JSON.stringify(api.logs)).not.toContain(api.fake.config.clientSecret);
    expect(JSON.stringify(api.logs)).not.toContain("fake-api-secret");
    expect(JSON.stringify(api.logs)).not.toContain(api.setupToken);
  });

  it("AC-F009-2 refuses a body that does not match, naming fields and not values", async () => {
    const response = await api.post("/v1/setup/buildbase", {
      token: api.setupToken,
      buildbase: { ...api.credentials(), serverUrl: "ftp://secret-host.example" },
    });
    expect(response.status).toBe(400);
    expect(JSON.stringify(await errorOf(response))).not.toContain("secret-host");
  });

  it("AC-F009-2 /config.json serves the BuildBase ids setup saved", async () => {
    await saveWith(api.setupToken);
    const config = await (await api.call("/config.json", null)).json<{ buildbase: object }>();
    expect(config.buildbase).toEqual({
      serverUrl: api.credentials().serverUrl,
      orgId: api.fake.config.orgId,
      clientId: api.fake.config.clientId,
    });
    expect(api.fake.config.clientId).not.toBe(CONFIGURED.BUILDBASE_CLIENT_ID);
  });
});

describe("the first admin and reruns", () => {
  it("AC-F009-3 the first person to sign in becomes instance admin, and SETUP_TOKEN stops working", async () => {
    await saveWith(api.setupToken);
    expect(await signInFirst("first@example.com")).toMatchObject({ admin: true });
    expect(await signInFirst("second@example.com")).toMatchObject({ admin: false });
    for (const response of [
      await api.post("/v1/setup/verify", { token: api.setupToken }),
      await saveWith(api.setupToken),
    ]) {
      expect(response.status).toBe(403);
      expect((await errorOf(response)).code).toBe("setup.token_retired");
    }
  });

  it("AC-F009-4 setup can be rerun only by an instance admin, never with the token again", async () => {
    await saveWith(api.setupToken);
    const { userId } = await signInFirst("admin@example.com");
    const { userId: other } = await signInFirst("member@example.com");

    const status = await api.post("/v1/setup/verify", {}, userId);
    expect(await status.json<Answer>()).toMatchObject({
      setup: { status: "complete", adminClaimed: true, tokenAccepted: false },
      via: "admin",
    });
    const rerun = await saveWith(undefined, userId);
    expect(rerun.status).toBe(200);
    expect((await rerun.json<Answer>()).via).toBe("admin");

    const notAdmin = await saveWith(undefined, other);
    expect(notAdmin.status).toBe(403);
    expect((await errorOf(notAdmin)).code).toBe("setup.not_instance_admin");
    const signedOut = await saveWith(undefined, null);
    expect(signedOut.status).toBe(401);
    const tokenAgain = await saveWith(api.setupToken, userId);
    expect(tokenAgain.status).toBe(403);
    expect((await errorOf(tokenAgain)).code).toBe("setup.token_retired");
  });

  it("AC-F009-1 AC-F009-2 AC-F009-3 AC-F009-4 the full first-run path with the fake BuildBase", async () => {
    expect((await api.call("/v1/settings/anything", null)).status).toBe(503);
    const verified = await api.post("/v1/setup/verify", { token: api.setupToken });
    expect((await verified.json<Answer>()).setup.status).toBe("required");
    expect((await saveWith(api.setupToken)).status).toBe(200);
    expect((await api.call("/v1/settings/anything", null)).status).toBe(401);
    const { userId, admin } = await signInFirst("owner@example.com");
    expect(admin).toBe(true);
    expect((await api.post("/v1/setup/verify", { token: api.setupToken })).status).toBe(403);
    expect((await api.post("/v1/setup/verify", {}, userId)).status).toBe(200);
    expect(new Set(api.outbound)).toEqual(new Set(["https://buildbase.test"]));
  });
});
