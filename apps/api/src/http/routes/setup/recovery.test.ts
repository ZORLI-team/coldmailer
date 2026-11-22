// CR-117, break-glass. Once the first admin exists the setup code is retired,
// so if BuildBase's client secret then goes stale nobody can sign in to fix it.
// Whoever can set the SETUP_TOKEN secret on the API Worker may still replace
// BuildBase's details, and nothing else, audited as `setup_token`.
import { createDatabase } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../fixtures/http.ts";
import { createVault } from "../../../platform/vault/index.ts";
import { BUILDBASE_CLIENT_SECRET } from "../../../platform/setup/index.ts";
import { instanceAudit } from "../../../platform/setup/fixtures/setup.ts";
import { setupFlow } from "./fixtures/setup-flow.ts";
import { useSetupApi } from "./fixtures/setup-api.ts";

const api = useSetupApi();
const { saveWith, signInFirst } = setupFlow(api);

/** BuildBase's details sent with `recover: true`, the break-glass request. */
const recover = (token: string | undefined, overrides = {}) =>
  api.post("/v1/setup/buildbase", {
    ...(token === undefined ? {} : { token }),
    recover: true,
    buildbase: { ...api.credentials(), ...overrides },
  });

async function savedClientSecret(): Promise<string> {
  const vault = createVault({ db: createDatabase(env.DB), env: api.workerEnv });
  return (await vault.forInstance().get(BUILDBASE_CLIENT_SECRET)).reveal();
}

async function lockedOut(): Promise<string> {
  expect((await saveWith(api.setupToken)).status).toBe(200);
  const { userId, admin } = await signInFirst("founder@example.com");
  expect(admin).toBe(true);
  // The client secret is rotated in BuildBase's console: the saved one is stale.
  api.fake.config.clientSecret = "rotated-in-the-console";
  return userId;
}

describe("replacing BuildBase's details with SETUP_TOKEN after the first admin", () => {
  it("AC-F009-4 CR-117 SETUP_TOKEN replaces the stale client secret, audited as setup_token", async () => {
    const saved = api.fake.config.clientSecret;
    try {
      const admin = await lockedOut();
      // Without `recover`, the token stays retired, as before.
      expect(
        (await saveWith(api.setupToken, null, { clientSecret: "rotated-in-the-console" })).status,
      ).toBe(403);
      const recovered = await recover(api.setupToken, { clientSecret: "rotated-in-the-console" });
      expect(recovered.status).toBe(200);
      expect(await savedClientSecret()).toBe("rotated-in-the-console");
      const answer = await recovered.json<{ setup: { adminClaimed: boolean }; via: string }>();
      expect(answer).toMatchObject({ via: "token", setup: { adminClaimed: true } });
      // The admin stays; nobody new became admin and no claim cookie was left.
      expect(recovered.headers.get("set-cookie")).toBeNull();
      const actors = (await instanceAudit()).map((row) => row.actor);
      expect(actors.at(-1)).toBe("setup_token");
      expect(actors).toContain(admin);
      expect(JSON.stringify(await instanceAudit())).not.toContain("rotated-in-the-console");
    } finally {
      api.fake.config.clientSecret = saved;
    }
  });

  it("AC-F009-4 CR-117 opens nothing else, and needs the exact SETUP_TOKEN", async () => {
    const saved = api.fake.config.clientSecret;
    try {
      await lockedOut();
      const wrong = await recover("not-the-token", { clientSecret: "rotated-in-the-console" });
      expect(wrong.status).toBe(401);
      expect((await errorOf(wrong)).code).toBe("setup.invalid_token");
      for (const [path, method, body] of [
        ["/v1/setup/verify", "POST", { token: api.setupToken }],
        ["/v1/setup/app-origins", "PUT", { token: api.setupToken, origins: [] }],
      ] as const) {
        const refused = await api.call(path, null, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        expect(refused.status, path).toBe(403);
        expect((await errorOf(refused)).code, path).toBe("setup.token_retired");
      }
      expect(await savedClientSecret()).toBe(saved);
    } finally {
      api.fake.config.clientSecret = saved;
    }
  });

  it("CR-123 SEC-4 SETUP_TOKEN cannot move the instance to another BuildBase organisation or address", async () => {
    const saved = api.fake.config.clientSecret;
    try {
      await lockedOut();
      for (const overrides of [
        { orgId: "fedcba9876543210fedcba98", clientSecret: "rotated-in-the-console" },
        { serverUrl: "https://identity.elsewhere.example", clientSecret: "rotated-in-the-console" },
      ]) {
        const refused = await recover(api.setupToken, overrides);
        expect(refused.status).toBe(403);
        expect((await errorOf(refused)).code).toBe("setup.recovery_scope");
      }
      expect(await savedClientSecret()).toBe(saved);
    } finally {
      api.fake.config.clientSecret = saved;
    }
  });

  it("AC-F009-4 CR-117 without a SETUP_TOKEN secret the retired setup code opens nothing", async () => {
    const saved = api.fake.config.clientSecret;
    const token = api.workerEnv.SETUP_TOKEN;
    try {
      await lockedOut();
      api.workerEnv.SETUP_TOKEN = "";
      const refused = await recover(token, { clientSecret: "rotated-in-the-console" });
      expect(refused.status).toBe(403);
      const error = await errorOf(refused);
      expect(error.code).toBe("setup.token_retired");
      expect(error.message).toContain("SETUP_TOKEN");
    } finally {
      api.workerEnv.SETUP_TOKEN = token;
      api.fake.config.clientSecret = saved;
    }
  });
});
