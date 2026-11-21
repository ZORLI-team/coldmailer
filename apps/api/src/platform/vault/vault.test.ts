// T-011: the vault on local D1: envelope encryption, masked reads and audited
// changes (AC-F008-1, AC-F008-2, AC-F008-3).
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { asc, auditLog, dataKeys, eq, vaultEntries } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { decodeText, importAesKey, open } from "./crypto.ts";
import { VAULT_ERRORS } from "./errors.ts";
import { change, START, vaultTest, type VaultTest } from "./fixtures/vault.ts";
import { importMasterKey } from "./master-key.ts";
import { secretMetadataSchema, SecretValue } from "./secret.ts";

beforeAll(() => migrate(env.DB));

const SECRET = "fake-secret-value-0001-wxyz";
const REPLACEMENT = "fake-secret-value-0002-abcd";
let test: VaultTest;
afterEach(() => test.cleanUp());

const setUp = () => (test = vaultTest());
const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (thrown: unknown) => (thrown instanceof AppError ? thrown : null),
  );
const auditRows = (workspaceId: string) =>
  test.db.forWorkspace(workspaceId).select(auditLog, { orderBy: [asc(auditLog.seq)] });

describe("envelope encryption", () => {
  it("AC-F008-1 stores ciphertext under a data key wrapped by MASTER_KEY, never the value", async () => {
    setUp();
    const ws = test.workspace();
    await test.vault.forWorkspace(ws).put("google.client_secret", SECRET, change());
    const scope = test.db.forWorkspace(ws);
    const [entry] = await scope.select(vaultEntries);
    const [key] = await scope.select(dataKeys);
    if (entry === undefined || key === undefined) throw new Error("rows missing");
    expect(JSON.stringify(entry)).not.toContain(SECRET);
    expect(JSON.stringify(entry)).not.toContain("fake-secret");
    expect(entry.dataKeyVersion).toBe(key.version);
    // Open the envelope by hand: MASTER_KEY unwraps the data key, which decrypts the entry.
    const master = await importMasterKey(test.masterKey);
    const raw = await open(
      master,
      { ciphertext: key.wrappedKey, iv: key.iv },
      `coldmailer:data_key:${ws}:1`,
    );
    if (raw === null) throw new Error("the data key did not unwrap");
    const dataKey = await importAesKey(raw);
    const context = `coldmailer:vault:${ws}:google.client_secret:1`;
    const plain = await open(dataKey, entry, context);
    expect(plain && decodeText(plain)).toBe(SECRET);
    expect(await open(master, entry, context)).toBeNull();
  });

  it("AC-F008-1 gives each workspace and the instance its own data key", async () => {
    setUp();
    const [a, b] = [test.workspace(), test.workspace()];
    await test.vault.forWorkspace(a).put("exa.api_key", SECRET, change());
    await test.vault.forWorkspace(b).put("exa.api_key", SECRET, change());
    await test.vault.forInstance().put("buildbase.api_token", SECRET, change());
    const keys = await Promise.all(
      [test.db.forWorkspace(a), test.db.forWorkspace(b), test.db.forInstance()].map((scope) =>
        scope.select(dataKeys),
      ),
    );
    expect(keys.map((rows) => rows.length)).toEqual([1, 1, 1]);
    expect(new Set(keys.map((rows) => rows[0]?.wrappedKey)).size).toBe(3);
    // A second secret reuses the account's key.
    await test.vault.forWorkspace(a).put("hubspot.token", REPLACEMENT, change());
    expect(await test.db.forWorkspace(a).select(dataKeys)).toHaveLength(1);
    expect((await test.vault.forWorkspace(b).get("exa.api_key")).reveal()).toBe(SECRET);
    expect((await test.vault.forInstance().get("buildbase.api_token")).reveal()).toBe(SECRET);
  });

  it("AC-F008-1 two first secrets stored at once share one data key", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.vault.forWorkspace(ws);
    await Promise.all([
      account.put("a.key", SECRET, change()),
      account.put("b.key", REPLACEMENT, change()),
    ]);
    expect(await test.db.forWorkspace(ws).select(dataKeys)).toHaveLength(1);
    const fresh = test.withKey(test.masterKey).forWorkspace(ws);
    expect((await fresh.get("a.key")).reveal()).toBe(SECRET);
    expect((await fresh.get("b.key")).reveal()).toBe(REPLACEMENT);
  });

  it("AC-F008-1 a ciphertext copied to another workspace does not decrypt there", async () => {
    setUp();
    const [a, b] = [test.workspace(), test.workspace()];
    await test.vault.forWorkspace(a).put("exa.api_key", SECRET, change());
    await test.vault.forWorkspace(b).put("exa.api_key", REPLACEMENT, change());
    const [stolen] = await test.db.forWorkspace(a).select(vaultEntries);
    if (stolen === undefined) throw new Error("row missing");
    await test.db.batch([
      test.db
        .forWorkspace(b)
        .update(
          vaultEntries,
          { ciphertext: stolen.ciphertext, iv: stolen.iv },
          eq(vaultEntries.name, "exa.api_key"),
        ),
    ]);
    const error = await errorOf(test.vault.forWorkspace(b).get("exa.api_key"));
    expect(error?.code).toBe(VAULT_ERRORS.secretUnreadable.code);
    expect(JSON.stringify(error?.toJSON())).not.toContain("fake-secret");
  });
});

describe("masked reads", () => {
  it("AC-F008-2 reads return masked metadata with the last 4 characters, never the value", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.vault.forWorkspace(ws);
    const stored = await account.put("google.client_secret", SECRET, change("usr_admin"));
    const described = await account.describe("google.client_secret");
    const listed = await account.list();
    for (const metadata of [stored, described, ...listed]) {
      expect(secretMetadataSchema.parse(metadata)).toEqual(metadata);
      expect(JSON.stringify(metadata)).not.toContain(SECRET);
      expect(metadata).toMatchObject({
        name: "google.client_secret",
        last4: "wxyz",
        masked: "••••wxyz",
      });
    }
    expect(described).toMatchObject({ createdAt: START, updatedBy: "usr_admin", lastUsedAt: null });
    const value = await account.get("google.client_secret");
    expect(value).toBeInstanceOf(SecretValue);
    expect(JSON.stringify({ value })).toBe('{"value":"••••wxyz"}');
    expect(String(value)).toBe("••••wxyz");
    expect(value.reveal()).toBe(SECRET);
  });

  it("AC-F008-2 a short secret shows no characters at all", async () => {
    setUp();
    const account = test.vault.forWorkspace(test.workspace());
    const stored = await account.put("smtp.password", "short-pass", change());
    expect(stored).toMatchObject({ last4: "", masked: "••••" });
    expect(String(await account.get("smtp.password"))).toBe("••••");
  });

  it("AC-F008-2 lists only the account's own secrets, by name", async () => {
    setUp();
    const [a, b] = [test.workspace(), test.workspace()];
    await test.vault.forWorkspace(a).put("z.key", SECRET, change());
    await test.vault.forWorkspace(a).put("a.key", SECRET, change());
    await test.vault.forWorkspace(b).put("b.key", SECRET, change());
    expect((await test.vault.forWorkspace(a).list()).map((each) => each.name)).toEqual([
      "a.key",
      "z.key",
    ]);
    expect(await errorOf(test.vault.forWorkspace(b).describe("a.key"))).toMatchObject({
      code: CORE_ERRORS.notFound.code,
    });
  });
});

describe("audited changes", () => {
  it("AC-F008-3 storing, replacing and deleting each write an audit entry with who and when", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.vault.forWorkspace(ws);
    const first = change("usr_first");
    await account.put("google.client_secret", SECRET, first);
    test.clock.advance(1000);
    const second = change("usr_second");
    const replaced = await account.replace("google.client_secret", REPLACEMENT, second);
    expect(replaced).toMatchObject({
      last4: "abcd",
      updatedBy: "usr_second",
      updatedAt: START + 1000,
    });
    expect((await account.get("google.client_secret")).reveal()).toBe(REPLACEMENT);
    test.clock.advance(1000);
    const third = change("usr_third");
    await account.delete("google.client_secret", third);
    expect(await account.list()).toEqual([]);
    const rows = await auditRows(ws);
    expect(rows.map((row) => [row.action, row.actor, row.createdAt, row.correlationId])).toEqual([
      ["secret.stored", "usr_first", START, first.correlationId],
      ["secret.replaced", "usr_second", START + 1000, second.correlationId],
      ["secret.deleted", "usr_third", START + 2000, third.correlationId],
    ]);
    expect(rows.every((row) => row.subject === "secret:google.client_secret")).toBe(true);
    expect(rows[1]).toMatchObject({
      before: { masked: "••••wxyz" },
      after: { masked: "••••abcd" },
    });
    expect(rows[2]).toMatchObject({ before: { masked: "••••abcd" }, after: null });
    expect(JSON.stringify(rows)).not.toContain("fake-secret");
  });

  it("AC-F008-3 runtime use only updates last_used_at", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.vault.forWorkspace(ws);
    await account.put("exa.api_key", SECRET, change("usr_admin"));
    const [before] = await test.db.forWorkspace(ws).select(vaultEntries);
    test.clock.advance(5000);
    await account.get("exa.api_key");
    const [after] = await test.db.forWorkspace(ws).select(vaultEntries);
    expect(after).toMatchObject({
      ciphertext: before?.ciphertext,
      iv: before?.iv,
      last4: before?.last4,
      updatedBy: "usr_admin",
      dataKeyVersion: before?.dataKeyVersion,
      lastUsedAt: START + 5000,
    });
    expect((await auditRows(ws)).map((row) => row.action)).toEqual(["secret.stored"]);
    expect((await account.describe("exa.api_key")).lastUsedAt).toBe(START + 5000);
  });

  it("AC-F008-3 refuses a taken name, a missing secret or bad input without an audit entry", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.vault.forWorkspace(ws);
    await account.put("exa.api_key", SECRET, change());
    expect(await errorOf(account.put("exa.api_key", REPLACEMENT, change()))).toMatchObject({
      code: CORE_ERRORS.conflict.code,
    });
    for (const attempt of [
      () => account.replace("missing.key", SECRET, change()),
      () => account.delete("missing.key", change()),
      () => account.get("missing.key"),
    ])
      expect(await errorOf(attempt())).toMatchObject({ code: CORE_ERRORS.notFound.code });
    for (const attempt of [
      () => account.put("Not A Name", SECRET, change()),
      () => account.put("ok.name", "", change()),
      () => account.put("ok.name", SECRET, { actor: "", correlationId: "cor" }),
    ])
      expect(await errorOf(attempt())).toMatchObject({ code: CORE_ERRORS.invalidInput.code });
    expect((await auditRows(ws)).map((row) => row.action)).toEqual(["secret.stored"]);
    expect((await account.get("exa.api_key")).reveal()).toBe(SECRET);
  });
});
