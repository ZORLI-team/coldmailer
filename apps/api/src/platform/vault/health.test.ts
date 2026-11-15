// T-011: a missing or wrong MASTER_KEY stops secret features and shows as a
// clear health error (AC-F008-4).
import { AppError } from "@ce/core/errors";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { VAULT_ERRORS } from "./errors.ts";
import { change, randomMasterKey, vaultTest, type VaultTest } from "./fixtures/vault.ts";
import { assertVaultReady, checkVaultHealth } from "./health.ts";

beforeAll(() => migrate(env.DB));

const SECRET = "fake-secret-value-0003-hijk";
let test: VaultTest;
afterEach(() => test.cleanUp());

const health = (masterKey: string | undefined, workspaceId?: string) =>
  checkVaultHealth({ db: test.db, env: { MASTER_KEY: masterKey }, workspaceId });
const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (thrown: unknown) => (thrown instanceof AppError ? thrown : null),
  );

describe("vault health", () => {
  it("AC-F008-4 reports ok with the right MASTER_KEY, before and after the first secret", async () => {
    test = vaultTest();
    expect(await health(test.masterKey)).toEqual({ status: "ok", dataKeys: "none" });
    await test.vault.forInstance().put("buildbase.api_token", SECRET, change());
    expect(await health(test.masterKey)).toEqual({ status: "ok", dataKeys: "verified" });
    await expect(
      assertVaultReady({ db: test.db, env: { MASTER_KEY: test.masterKey } }),
    ).resolves.toBeUndefined();
  });

  it("AC-F008-4 reports a clear error for a missing or malformed MASTER_KEY", async () => {
    test = vaultTest();
    expect(await health(undefined)).toEqual({
      status: "error",
      code: "vault.master_key_missing",
      message: VAULT_ERRORS.masterKeyMissing.description,
    });
    expect(await health("not-a-key")).toMatchObject({
      status: "error",
      code: "vault.master_key_invalid",
    });
    const refused = await errorOf(
      test.withKey(undefined).forInstance().put("a.key", SECRET, change()),
    );
    expect(refused).toMatchObject({ code: "vault.master_key_missing", status: 503 });
  });

  it("AC-F008-4 with a wrong MASTER_KEY, health reports it and secret features refuse to start", async () => {
    test = vaultTest();
    const ws = test.workspace();
    await test.vault.forInstance().put("buildbase.api_token", SECRET, change());
    await test.vault.forWorkspace(ws).put("exa.api_key", SECRET, change());
    const wrong = randomMasterKey();
    const report = await health(wrong);
    expect(report).toEqual({
      status: "error",
      code: "vault.master_key_wrong",
      message: VAULT_ERRORS.masterKeyWrong.description,
    });
    expect(JSON.stringify(report)).not.toContain(wrong);
    expect(
      await errorOf(assertVaultReady({ db: test.db, env: { MASTER_KEY: wrong } })),
    ).toMatchObject({
      code: "vault.master_key_wrong",
      status: 503,
    });
    const vault = test.withKey(wrong);
    for (const attempt of [
      () => vault.forInstance().get("buildbase.api_token"),
      () => vault.forWorkspace(ws).get("exa.api_key"),
      () => vault.forWorkspace(ws).put("hubspot.token", SECRET, change()),
      () => vault.forWorkspace(ws).replace("exa.api_key", SECRET, change()),
    ])
      expect(await errorOf(attempt())).toMatchObject({
        code: "vault.master_key_wrong",
        status: 503,
      });
    // Metadata stays readable, and the right key still opens everything.
    expect((await vault.forWorkspace(ws).describe("exa.api_key")).masked).toBe("••••hijk");
    expect((await test.vault.forWorkspace(ws).get("exa.api_key")).reveal()).toBe(SECRET);
  });

  it("AC-F008-4 checks a named workspace's data key too", async () => {
    test = vaultTest();
    const ws = test.workspace();
    await test.vault.forWorkspace(ws).put("exa.api_key", SECRET, change());
    expect(await health(test.masterKey)).toEqual({ status: "ok", dataKeys: "none" });
    expect(await health(test.masterKey, ws)).toEqual({ status: "ok", dataKeys: "verified" });
    expect(await health(randomMasterKey(), ws)).toMatchObject({ code: "vault.master_key_wrong" });
  });
});
