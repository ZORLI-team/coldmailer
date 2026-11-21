// T-072: GET /health on a Worker with its bindings says whether first-run
// setup is complete and whether MASTER_KEY opens the vault (CR-023), so the
// person who deployed staging knows when to open the setup page.
import { describe, expect, it } from "vitest";
import { useSetupApi } from "../setup/fixtures/setup-api.ts";
import { loggedCodes, setupFlow } from "../setup/fixtures/setup-flow.ts";

const api = useSetupApi();
const { saveWith, signInFirst } = setupFlow(api);

interface Health {
  status: string;
  setup?: { status: string; adminClaimed: boolean };
  vault?: { status: string; code?: string; message?: string };
}

const health = (env: object = api.workerEnv) =>
  api.app.request("https://api.example.com/health", {}, env);

describe("GET /health on the deployed Worker", () => {
  it("T-072 reports first-run setup as required until BuildBase details are saved, then complete", async () => {
    const before = await health();
    expect(before.status).toBe(200);
    expect(before.headers.get("Cache-Control")).toBe("no-store");
    expect(await before.json<Health>()).toEqual({
      status: "ok",
      setup: { status: "required", adminClaimed: false },
      vault: { status: "ok" },
    });

    expect((await saveWith(api.setupToken)).status).toBe(200);
    expect(await (await health()).json<Health>()).toMatchObject({
      setup: { status: "complete", adminClaimed: false },
    });

    await signInFirst("owner@example.com");
    expect(await (await health()).json<Health>()).toMatchObject({
      setup: { status: "complete", adminClaimed: true },
      vault: { status: "ok" },
    });
  });

  it("T-072 AC-F008-4 reports a missing or malformed MASTER_KEY by code, still answering 200", async () => {
    const missing = await health({ ...api.workerEnv, MASTER_KEY: undefined });
    expect(missing.status).toBe(200);
    const body = await missing.json<Health>();
    expect(body.status).toBe("ok");
    expect(body.setup).toEqual({ status: "required", adminClaimed: false });
    expect(body.vault).toMatchObject({ status: "error", code: "vault.master_key_missing" });
    expect(body.vault?.message).toContain("MASTER_KEY");

    const malformed = await health({ ...api.workerEnv, MASTER_KEY: "not base64 at all" });
    expect((await malformed.json<Health>()).vault).toMatchObject({
      status: "error",
      code: "vault.master_key_invalid",
    });
  });

  it("T-072 never answers a secret and never issues the setup code", async () => {
    const env = { ...api.workerEnv, SETUP_TOKEN: undefined };
    const text = await (await health(env)).text();
    expect(text).not.toContain(api.workerEnv.MASTER_KEY);
    expect(text).not.toContain(api.setupToken);
    expect(loggedCodes(api.logs)).toEqual([]);
  });
});
