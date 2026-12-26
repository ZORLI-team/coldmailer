// T-065: the workspace export (AC-F052-1, AC-F052-3) in the Workers pool:
// asking for it (data.export, recent sign-in, audited) records it pending
// and the export job writes a zip to R2 with every table holding the
// workspace's rows and a manifest; secrets are left out. Fake values only.
import { AppError } from "@ce/core/errors";
import { EVENT_LIVE_DAYS } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import { outboxEvents, workspaceTables } from "@ce/db";
import { DATA_RIGHTS_ERRORS } from "./errors.ts";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  auditOf,
  checked,
  eventsOf,
  exported,
  member,
  provisionedWorkspace,
  send,
  unzip,
  useDataRights,
} from "./fixtures/data-rights.ts";
import { seededCompany, seededPerson } from "./fixtures/people.ts";
import { archiveWorkspace } from "../../cron/event-archive.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { clock, db } from "../mailboxes/fixtures/mailboxes-api.ts";

useDataRights();

interface ExportView {
  id: string;
  status: string;
  tables: number | null;
  rows: number | null;
  bytes: number | null;
}

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const company = await seededCompany(workspaceId);
  await seededPerson(workspaceId, company, "Dana Okafor");
  return { workspaceId, as: member(workspaceId) };
}

describe("the workspace export", () => {
  it("CL-SEC-01 AC-F052-3 needs data.export, and a recent sign-in to ask for or download one", async () => {
    const { as } = await setUp();
    checked.length = 0;
    expect((await send("POST", "/v1/exports", { ...as, deny: "data.export" })).status).toBe(403);
    expect((await send("POST", "/v1/exports", { ...as, stale: true })).status).toBe(403);
    expect(checked).toContain("data.export");
    const asked = await send("POST", "/v1/exports", as);
    const { id } = await asked.json<ExportView>();
    expect((await send("GET", `/v1/exports/${id}`, { ...as, deny: "data.export" })).status).toBe(
      403,
    );
    expect((await send("GET", `/v1/exports/${id}/file`, { ...as, stale: true })).status).toBe(403);
    const other = member((await provisionedWorkspace()).workspaceId);
    expect((await send("GET", `/v1/exports/${id}`, other)).status).toBe(404);
  });

  it("CR-139 lists the workspace's latest exports, newest first, to people who may export", async () => {
    const { as } = await setUp();
    const first = await (await send("POST", "/v1/exports", as)).json<ExportView>();
    clock.advance(1000);
    const second = await (await send("POST", "/v1/exports", as)).json<ExportView>();
    const list = await send("GET", "/v1/exports", as);
    expect(list.status).toBe(200);
    const { items } = await list.json<{ items: ExportView[] }>();
    expect(items.map((item) => item.id)).toEqual([second.id, first.id]);
    expect((await send("GET", "/v1/exports", { ...as, deny: "data.export" })).status).toBe(403);
    const other = member((await provisionedWorkspace()).workspaceId);
    expect((await (await send("GET", "/v1/exports", other)).json<{ items: [] }>()).items).toEqual(
      [],
    );
  });

  it("AC-F052-1 AC-F052-3 produces a zip in R2 with every table for the workspace and a manifest, audited", async () => {
    const { workspaceId, as } = await setUp();
    const asked = await send("POST", "/v1/exports", as);
    expect(asked.status, await asked.clone().text()).toBe(202);
    const pending = await asked.json<ExportView>();
    expect(pending).toMatchObject({ status: "pending", tables: null });
    expect((await send("GET", `/v1/exports/${pending.id}/file`, as)).status).toBe(409);
    const [event] = await eventsOf(workspaceId, "export.requested");
    expect(event?.id).toBe(pending.id);
    if (event === undefined) throw new Error("no export.requested");
    expect(await exported(event)).toMatchObject({ kind: "processed" });
    const ready = await (await send("GET", `/v1/exports/${pending.id}`, as)).json<ExportView>();
    expect(ready).toMatchObject({ status: "ready", tables: workspaceTables().length });
    const object = await env.BLOBS.get(`exports/${workspaceId}/${pending.id}.zip`);
    expect(object).not.toBeNull();
    const download = await send("GET", `/v1/exports/${pending.id}/file`, as);
    expect(download.status).toBe(200);
    expect(download.headers.get("Content-Type")).toBe("application/zip");
    const files = await unzip(new Uint8Array(await download.arrayBuffer()));
    const manifest = JSON.parse(files.get("manifest.json") ?? "{}") as {
      workspaceId: string;
      tables: { name: string; files: { file: string }[]; rows: number; omittedColumns: string[] }[];
    };
    expect(manifest.workspaceId).toBe(workspaceId);
    expect(manifest.tables.map((table) => table.name)).toEqual(
      workspaceTables().map((each) => each.name),
    );
    for (const table of manifest.tables) {
      const lines = (files.get(table.files[0]?.file ?? "") ?? "")
        .split("\n")
        .filter((line) => line.length > 0);
      expect(lines, table.name).toHaveLength(table.rows);
      for (const line of lines) expect(JSON.parse(line)).toMatchObject({ workspaceId });
    }
    const count = (name: string) => manifest.tables.find((table) => table.name === name)?.rows;
    expect(count("contacts")).toBe(1);
    expect(count("messages")).toBe(2);
    expect(count("suppressions")).toBe(0);
    expect(ready.rows).toBe(manifest.tables.reduce((total, table) => total + table.rows, 0));
    // Secrets stay in the vault: no ciphertext, wrapped key or key hash is exported.
    expect(manifest.tables.find((table) => table.name === "vault_entries")?.omittedColumns).toEqual(
      ["ciphertext", "iv"],
    );
    expect(files.get("tables/vault_entries.jsonl")).not.toContain("ciphertext");
    expect(files.get("tables/data_keys.jsonl")).not.toContain("wrappedKey");
    expect((await auditOf(workspaceId, "export.requested")).map((row) => row.actor)).toEqual([
      as.userId,
    ]);
    expect((await auditOf(workspaceId, "export.downloaded")).map((row) => row.subject)).toEqual([
      `export:${pending.id}`,
    ]);
    const [completed] = await eventsOf(workspaceId, "export.completed");
    expect(completed?.payload).toMatchObject({ exportId: pending.id, status: "ready" });
  });

  it("CR-231 events that left the database are in the export, before those still in it", async () => {
    const { workspaceId, as } = await setUp();
    await send("POST", "/v1/exports", as);
    const [old] = await eventsOf(workspaceId, "export.requested");
    if (old === undefined) throw new Error("no export.requested");
    const workspace = db().forWorkspace(workspaceId);
    await workspace.update(outboxEvents, { dispatchedAt: clock.now() }, undefined);
    clock.advance((EVENT_LIVE_DAYS + 1) * MS_PER_DAY);
    const runtime = createEventRuntime(env, { now: () => clock.now() });
    const moved = await archiveWorkspace(runtime, env.BLOBS, workspaceId);
    expect(moved).toBeGreaterThan(0);
    const { id } = await (await send("POST", "/v1/exports", as)).json<ExportView>();
    const [event] = await eventsOf(workspaceId, "export.requested");
    expect(event?.id).toBe(id);
    if (event === undefined) throw new Error("no second export.requested");
    expect(await exported(event)).toMatchObject({ kind: "processed" });
    const file = await send("GET", `/v1/exports/${id}/file`, as);
    const files = await unzip(new Uint8Array(await file.arrayBuffer()));
    const events = (files.get("tables/outbox_events.jsonl") ?? "")
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => (JSON.parse(line) as { id: string }).id);
    expect(events).toHaveLength(moved + 1);
    expect(events.indexOf(old.id)).toBeLessThan(moved);
    expect(events.at(-1)).toBe(id);
  });

  it("AC-F052-1 a redelivered request writes nothing twice; a busy R2 retries and an export too large fails", async () => {
    const { workspaceId, as } = await setUp();
    const { id } = await (await send("POST", "/v1/exports", as)).json<ExportView>();
    const [event] = await eventsOf(workspaceId, "export.requested");
    if (event === undefined) throw new Error("no export.requested");
    await exported(event);
    expect(await exported(event, env.BLOBS, 2)).toMatchObject({ kind: "skipped" });
    expect(await eventsOf(workspaceId, "export.completed")).toHaveLength(1);
    const second = await (await send("POST", "/v1/exports", as)).json<ExportView>();
    const [, again] = await eventsOf(workspaceId, "export.requested");
    if (again === undefined) throw new Error("no second export.requested");
    // R2 failing now is tried again; the export waits.
    const busy = {
      createMultipartUpload: () => Promise.reject(new TypeError("R2 is busy")),
    } as unknown as R2Bucket;
    expect(await exported(again, busy)).toMatchObject({ kind: "retry" });
    expect(await (await send("GET", `/v1/exports/${second.id}`, as)).json()).toMatchObject({
      status: "pending",
    });
    // An export no zip can hold fails for good, and says why.
    const full = {
      createMultipartUpload: () => Promise.reject(new AppError(DATA_RIGHTS_ERRORS.exportTooLarge)),
    } as unknown as R2Bucket;
    expect(await exported(again, full, 2)).toMatchObject({ kind: "processed" });
    expect(await (await send("GET", `/v1/exports/${second.id}`, as)).json()).toMatchObject({
      status: "failed",
      failureCode: "data_rights.export_too_large",
    });
    expect((await send("GET", `/v1/exports/${second.id}/file`, as)).status).toBe(409);
    expect(id).not.toBe(second.id);
  });
});
