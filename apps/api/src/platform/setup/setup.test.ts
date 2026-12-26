// T-013: first-run setup on local D1 and KV with a fake BuildBase (F-009).
import { SETUP_TOKEN_MIN_CHARACTERS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { CONFIGURED } from "../../http/fixtures/http.ts";
import { instanceAudit, setupFor, storedText, useSetupHarness } from "./fixtures/setup.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { createVault } from "../vault/index.ts";
import { BUILDBASE_CLIENT_SECRET, savedSecret, withSecrets } from "./secrets.ts";
import { setupConfigSource } from "./worker.ts";
import { checkRecoveryToken, checkSetupToken, sameToken } from "./token.ts";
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

const fresh = setupStateSchema.parse({
  buildbase: null,
  completedAt: null,
  instanceAdmins: [],
  tokenRetiredAt: null,
});

describe("SETUP_TOKEN", () => {
  it("CR-123 SEC-4 a token shorter than SETUP_TOKEN_MIN_CHARACTERS never reopens setup", async () => {
    const short = "a".repeat(SETUP_TOKEN_MIN_CHARACTERS - 1);
    expect(await codeOf(() => checkRecoveryToken({ SETUP_TOKEN: short }, short))).toMatchObject({
      code: "setup.recovery_token_weak",
    });
    const long = "a".repeat(SETUP_TOKEN_MIN_CHARACTERS);
    await expect(checkRecoveryToken({ SETUP_TOKEN: long }, long)).resolves.toBeUndefined();
  });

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

describe("saving details over older ones", () => {
  it("CR-223 when the details cannot be saved, the secrets of before come back", async () => {
    const vault = createVault({
      db: createEventRuntime(env).db,
      env: { MASTER_KEY: harness.workerEnv.MASTER_KEY },
      now: () => Date.now(),
    });
    const change = { actor: "test", correlationId: newId("cor") };
    await setupFor(harness).saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    const failed = withSecrets(vault, { [BUILDBASE_CLIENT_SECRET]: "fake-new" }, change, () =>
      Promise.reject(new AppError(CORE_ERRORS.conflict)),
    );
    await expect(failed).rejects.toMatchObject({ code: CORE_ERRORS.conflict.code });
    const { clientSecret } = harness.credentials();
    expect((await savedSecret(vault, BUILDBASE_CLIENT_SECRET)) === clientSecret).toBe(true);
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
