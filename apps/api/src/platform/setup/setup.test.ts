// T-013: first-run setup on local D1 and KV with a fake BuildBase (F-009).
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { CONFIGURED } from "../../http/fixtures/http.ts";
import { buildBaseCredentialsSchema, testBuildBaseCredentials } from "./credentials.ts";
import { instanceAudit, setupFor, storedText, useSetupHarness } from "./fixtures/setup.ts";
import { setupConfigSource } from "./worker.ts";
import { checkSetupToken, sameToken } from "./token.ts";
import { setupStateSchema } from "./state.ts";

const harness = useSetupHarness();
const RETURN_URL = "https://api.example.com/";

async function codeOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error instanceof AppError ? { code: error.code, details: error.details } : error;
  }
  return "no error";
}

function credentialTest(overrides: Partial<ReturnType<typeof harness.credentials>> = {}) {
  return testBuildBaseCredentials(
    { ...harness.credentials(), ...overrides },
    { fetch: (input, init) => fetch(input, init), returnUrl: RETURN_URL },
  );
}

const fresh = setupStateSchema.parse({
  buildbase: null,
  completedAt: null,
  instanceAdmins: [],
  tokenRetiredAt: null,
});

describe("SETUP_TOKEN", () => {
  it("AC-F009-3 accepts only the configured token, compared in constant time", async () => {
    expect(await sameToken("abc", "abc")).toBe(true);
    expect(await sameToken("abc", "abd")).toBe(false);
    expect(await sameToken("abc", "abcd")).toBe(false);
    await expect(checkSetupToken(fresh, { SETUP_TOKEN: "abc" }, "abc")).resolves.toBeUndefined();
    expect(await codeOf(() => checkSetupToken(fresh, { SETUP_TOKEN: "abc" }, "abd"))).toMatchObject(
      {
        code: "setup.invalid_token",
      },
    );
    expect(await codeOf(() => checkSetupToken(fresh, {}, "abc"))).toMatchObject({
      code: "setup.token_not_configured",
    });
    expect(await codeOf(() => checkSetupToken(fresh, { SETUP_TOKEN: "  " }, ""))).toMatchObject({
      code: "setup.token_not_configured",
    });
  });

  it("AC-F009-3 never works once an instance admin exists, even when it is right", async () => {
    const claimed = { ...fresh, instanceAdmins: ["usr_first"], tokenRetiredAt: 1 };
    expect(
      await codeOf(() => checkSetupToken(claimed, { SETUP_TOKEN: "abc" }, "abc")),
    ).toMatchObject({
      code: "setup.token_retired",
    });
  });
});

describe("the BuildBase credential test", () => {
  it("AC-F009-2 accepts details BuildBase accepts, with a token exchange", async () => {
    const exchanges = harness.fake.requestsTo("/api/v1/auth/service-session").length;
    const requests = harness.fake.requestsTo("/api/v1/auth/request").length;
    await expect(credentialTest()).resolves.toBeUndefined();
    expect(harness.fake.requestsTo("/api/v1/auth/service-session")).toHaveLength(exchanges + 1);
    expect(harness.fake.requestsTo("/api/v1/auth/request")).toHaveLength(requests + 1);
    expect(new Set(harness.outbound)).toEqual(new Set(["https://buildbase.test"]));
  });

  it("AC-F009-2 names the fields BuildBase refused, never their values", async () => {
    const wrongToken = `${harness.fake.config.orgId}:not-the-secret`;
    const refused = await codeOf(() => credentialTest({ apiToken: wrongToken }));
    expect(refused).toEqual({
      code: "setup.credentials_refused",
      details: { fields: ["apiToken"] },
    });
    expect(JSON.stringify(refused)).not.toContain("not-the-secret");

    expect(await codeOf(() => credentialTest({ clientId: "someone-else" }))).toEqual({
      code: "setup.credentials_refused",
      details: { fields: ["clientId", "orgId"] },
    });
  });

  it("AC-F009-2 refuses a token of another organisation without sending it", async () => {
    const before = harness.fake.requestsTo("/api/v1/auth/service-session").length;
    const otherOrg = `fedcba9876543210fedcba98:${"x".repeat(8)}`;
    expect(await codeOf(() => credentialTest({ apiToken: otherOrg }))).toMatchObject({
      details: { fields: ["apiToken"] },
    });
    expect(harness.fake.requestsTo("/api/v1/auth/service-session")).toHaveLength(before);
  });

  it("AC-F009-2 answers 503 when BuildBase cannot be reached or does not have the route", async () => {
    const down = await codeOf(() =>
      testBuildBaseCredentials(harness.credentials(), {
        fetch: () => Promise.reject(new Error("connection refused")),
        returnUrl: RETURN_URL,
      }),
    );
    expect(down).toMatchObject({
      code: "dependency.unavailable",
      details: { service: "buildbase" },
    });
    const missing = await codeOf(() =>
      testBuildBaseCredentials(harness.credentials(), {
        fetch: () => Promise.resolve(new Response("not here", { status: 404 })),
        returnUrl: RETURN_URL,
      }),
    );
    expect(missing).toMatchObject({ code: "dependency.unavailable", details: { status: 404 } });
  });

  it("AC-F009-2 takes only an https BuildBase URL (http only for a local host)", () => {
    const base = harness.credentials();
    expect(
      buildBaseCredentialsSchema.safeParse({ ...base, serverUrl: "http://buildbase.example" })
        .success,
    ).toBe(false);
    expect(
      buildBaseCredentialsSchema.parse({ ...base, serverUrl: "http://localhost:8790/" }).serverUrl,
    ).toBe("http://localhost:8790");
    expect(buildBaseCredentialsSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });
});

describe("saving BuildBase details", () => {
  it("AC-F009-2 tests first, then puts the secrets in the vault and the ids in the setup state", async () => {
    const setup = setupFor(harness);
    const stored = await setup.saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    expect(stored.state.buildbase).toEqual({
      serverUrl: "https://buildbase.test",
      orgId: harness.fake.config.orgId,
      clientId: harness.fake.config.clientId,
    });
    expect(stored.state.completedAt).not.toBeNull();
    const text = await storedText();
    expect(text).not.toContain(harness.fake.config.clientSecret);
    expect(text).not.toContain(harness.fake.config.apiToken.split(":")[1]);
    const audit = await instanceAudit();
    expect(audit.map((row) => row.action)).toEqual([
      "secret.stored",
      "secret.stored",
      "setting.changed",
    ]);
    expect(audit.every((row) => row.actor === "setup_token")).toBe(true);
  });

  it("AC-F009-2 saves nothing when BuildBase refuses the details", async () => {
    const setup = setupFor(harness);
    const wrong = { ...harness.credentials(), clientId: "someone-else" };
    expect(
      await codeOf(() => setup.saveBuildBase(wrong, { via: "token" }, RETURN_URL)),
    ).toMatchObject({
      code: "setup.credentials_refused",
    });
    expect((await setup.store.read()).state.buildbase).toBeNull();
    expect(await instanceAudit()).toEqual([]);
  });

  it("AC-F009-2 saves nothing when MASTER_KEY cannot open the vault", async () => {
    const setup = setupFor({ ...harness, workerEnv: { ...harness.workerEnv, MASTER_KEY: "" } });
    const asked = harness.fake.requestsTo("/api/v1/auth/").length;
    expect(
      await codeOf(() => setup.saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL)),
    ).toMatchObject({
      code: "vault.master_key_missing",
    });
    expect(harness.fake.requestsTo("/api/v1/auth/")).toHaveLength(asked);
    expect((await setup.store.read()).state.completedAt).toBeNull();
  });
});

describe("the first admin", () => {
  it("AC-F009-3 the first person to sign in after setup becomes instance admin; nobody after", async () => {
    const setup = setupFor(harness);
    const proof = harness.setupToken;
    expect(await setup.claimFirstAdmin("usr_early", newId("cor"), proof)).toBe(false);
    await setup.saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    expect(await setup.claimFirstAdmin("usr_first", newId("cor"), proof)).toBe(true);
    expect(await setup.claimFirstAdmin("usr_second", newId("cor"), proof)).toBe(false);
    expect(await setup.claimFirstAdmin("usr_first", newId("cor"))).toBe(true);
    const { state } = await setup.store.read();
    expect(state.instanceAdmins).toEqual(["usr_first"]);
    expect(state.tokenRetiredAt).not.toBeNull();
    expect(await codeOf(() => setup.checkToken(harness.setupToken))).toMatchObject({
      code: "setup.token_retired",
    });
  });

  it("AC-F009-3 of two people signing in at once, exactly one becomes admin", async () => {
    await setupFor(harness).saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    const people = ["usr_a", "usr_b", "usr_c"];
    const won = await Promise.all(
      people.map((person) =>
        setupFor(harness).claimFirstAdmin(person, newId("cor"), harness.setupToken),
      ),
    );
    expect(won.filter(Boolean)).toHaveLength(1);
    const { state } = await setupFor(harness).store.readFresh();
    expect(state.instanceAdmins).toEqual([people[won.indexOf(true)]]);
  });
});

describe("the first admin needs the setup code (D-024)", () => {
  it("AC-F009-3 signing in first without the code, or with a wrong one, makes nobody admin", async () => {
    const setup = setupFor(harness);
    await setup.saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    expect(await setup.claimFirstAdmin("usr_stranger", newId("cor"))).toBe(false);
    expect(await setup.claimFirstAdmin("usr_stranger", newId("cor"), "guess")).toBe(false);
    const { state } = await setup.store.readFresh();
    expect(state.instanceAdmins).toEqual([]);
    expect(state.tokenRetiredAt).toBeNull();
    expect(await setup.claimFirstAdmin("usr_owner", newId("cor"), harness.setupToken)).toBe(true);
  });
});

describe("the runtime config source", () => {
  it("AC-F009-2 /config.json serves the BuildBase ids setup saved, else the variables' ids", async () => {
    const vars = { ...env, ...CONFIGURED };
    const before = await setupConfigSource(vars);
    expect(before.ok && before.config.buildbase.clientId).toBe(CONFIGURED.BUILDBASE_CLIENT_ID);
    await setupFor(harness).saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    const after = await setupConfigSource(vars);
    expect(after.ok && after.config.buildbase).toEqual({
      serverUrl: harness.credentials().serverUrl,
      orgId: harness.fake.config.orgId,
      clientId: harness.fake.config.clientId,
    });
    const noBindings = await setupConfigSource(CONFIGURED);
    expect(noBindings.ok && noBindings.config.buildbase.clientId).toBe(
      CONFIGURED.BUILDBASE_CLIENT_ID,
    );
  });
});
