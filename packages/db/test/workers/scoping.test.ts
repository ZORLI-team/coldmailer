// AC-F004-1 on local D1: cross-workspace reads, updates and deletes reach nothing.
import { newId } from "@ce/core/ids";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, eq, settings, vaultEntries } from "../../src/index.ts";

const WS_A = newId("ws");
const WS_B = newId("ws");
const data = createDatabase(env.DB);
const a = data.forWorkspace(WS_A);
const b = data.forWorkspace(WS_B);
const instance = data.forInstance();

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await data.batch([
    a.insert(settings, { section: "mail", value: { owner: "a" } }),
    b.insert(settings, { section: "mail", value: { owner: "b" } }),
    instance.insert(settings, { section: "mail", value: { owner: "instance" } }),
  ]);
});

describe("db.forWorkspace(id) on local D1", () => {
  it("AC-F004-1 reads only its own workspace's rows", async () => {
    expect((await a.select(settings)).map((row) => row.value)).toEqual([{ owner: "a" }]);
    expect(
      (await b.select(settings, { where: eq(settings.section, "mail") })).map((row) => row.value),
    ).toEqual([{ owner: "b" }]);
    expect((await instance.select(settings)).map((row) => row.value)).toEqual([
      { owner: "instance" },
    ]);
    expect(await data.forWorkspace(newId("ws")).select(settings)).toEqual([]);
  });

  it("AC-F004-1 cannot update or delete another workspace's rows", async () => {
    const changed = await a.update(settings, { value: { owner: "a2" } });
    expect(changed.map((row) => row.workspaceId)).toEqual([WS_A]);
    expect(await data.forWorkspace(newId("ws")).update(settings, { version: 7 })).toEqual([]);
    expect(await data.forWorkspace(newId("ws")).delete(settings)).toEqual([]);
    expect((await b.select(settings)).map((row) => [row.value, row.version])).toEqual([
      [{ owner: "b" }, 1],
    ]);
    expect((await instance.select(settings)).map((row) => row.value)).toEqual([
      { owner: "instance" },
    ]);
  });

  it("AC-F004-1 updates and deletes its own rows, keeping workspace and creation time", async () => {
    const [before] = await a.select(settings);
    const [after] = await a.update(settings, { version: 2 }, eq(settings.section, "mail"));
    expect(after).toMatchObject({ workspaceId: WS_A, version: 2, createdAt: before?.createdAt });
    await a.insert(vaultEntries, {
      name: "x.key",
      ciphertext: "c",
      iv: "i",
      dataKeyVersion: 1,
      last4: "1234",
    });
    expect(await b.delete(vaultEntries)).toEqual([]);
    expect(await a.delete(vaultEntries)).toHaveLength(1);
  });

  it("uses the workspace index for scoped list reads (CL-DATA-03)", async () => {
    const { sql, params } = a.select(settings, { orderBy: [settings.section] }).toSQL();
    const plan = await env.DB.prepare(`explain query plan ${sql}`)
      .bind(...params)
      .all<{ detail: string }>();
    expect(plan.results.map((row) => row.detail).join("\n")).toMatch(
      /USING INDEX settings_workspace_section/,
    );
  });
});
