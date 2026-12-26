// CR-234: a workspace larger than one zip is exported as several, each
// written by its own event from where the one before stopped: no row twice,
// none missed, the manifest in the last. A person deleted meanwhile ends it.
import { EVENT_LIVE_DAYS, EXPORT_HOLDS_EVENTS_HOURS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import { outboxEvents, workspaceTables } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { archiveWorkspace } from "../../cron/event-archive.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { clock, db } from "../mailboxes/fixtures/mailboxes-api.ts";
import { EXPORT_LIMITS } from "./export-rows.ts";
import type { ExportManifest } from "./export.ts";
import {
  eventsOf,
  exported,
  member,
  provisionedWorkspace,
  send,
  unzip,
  useDataRights,
} from "./fixtures/data-rights.ts";
import { seededCompany, seededPerson } from "./fixtures/people.ts";
import { deleteExports } from "./retention.ts";

useDataRights();

interface ExportView {
  id: Id<"evt">;
  status: string;
  files: number;
  rows: number | null;
  bytes: number | null;
  file: string | null;
  failureCode: string | null;
}

const FEW_ROWS = { ...EXPORT_LIMITS, rows: 5 };
const LITTLE_TEXT = { ...EXPORT_LIMITS, bytes: 1 };
const runtime = () => createEventRuntime(env, { now: () => clock.now() });

async function asked() {
  const { workspaceId } = await provisionedWorkspace();
  const company = await seededCompany(workspaceId);
  for (const name of ["Dana Okafor", "Sam Rivera", "Kim Osei"])
    await seededPerson(workspaceId, company, name);
  const as = member(workspaceId);
  const { id } = await (await send("POST", "/v1/exports", as)).json<ExportView>();
  const view = async () => await (await send("GET", `/v1/exports/${id}`, as)).json<ExportView>();
  return { workspaceId, as, id, view };
}

/** Delivers the export's next event. */
async function step(workspaceId: Id<"ws">, limits = FEW_ROWS, blobs = env.BLOBS, attempts = 1) {
  const later = await eventsOf(workspaceId, "export.continued");
  const event = later.at(-1) ?? (await eventsOf(workspaceId, "export.requested"))[0];
  if (event === undefined) throw new Error("no export.requested");
  return { event, result: await exported(event, blobs, attempts, limits) };
}

describe("an export of several zips", () => {
  it.each([
    ["rows", FEW_ROWS],
    ["text", LITTLE_TEXT],
  ])(
    "CR-234 every row is in one of the zips, once, when a zip is full of %s",
    async (_, limits) => {
      const { workspaceId, as, id, view } = await asked();
      await step(workspaceId, limits);
      expect(await view()).toMatchObject({ status: "pending", files: 1, file: null });
      expect((await send("GET", `/v1/exports/${id}/file`, as)).status).toBe(409);
      for (let left = workspaceTables().length; left > 0; left -= 1) {
        if ((await view()).status !== "pending") break;
        await step(workspaceId, limits);
      }
      const ready = await view();
      expect(ready).toMatchObject({ status: "ready", file: "ready" });
      expect(ready.files).toBeGreaterThan(2);

      const zips: Map<string, string>[] = [];
      let bytes = 0;
      for (let file = 1; file <= ready.files; file += 1) {
        const answer = await send("GET", `/v1/exports/${id}/file?file=${String(file)}`, as);
        const name = file === 1 ? `${id}.zip` : `${id}-${String(file)}.zip`;
        expect(answer.headers.get("Content-Disposition")).toContain(name);
        const zip = new Uint8Array(await answer.arrayBuffer());
        bytes += zip.length;
        zips.push(await unzip(zip));
      }
      expect(bytes).toBe(ready.bytes);
      expect(zips.slice(0, -1).some((zip) => zip.has("manifest.json"))).toBe(false);
      // Unpacked into one folder, no file replaces another.
      const names = zips.flatMap((zip) => [...zip.keys()]);
      expect(new Set(names).size).toBe(names.length);
      const manifest = JSON.parse(zips.at(-1)?.get("manifest.json") ?? "{}") as ExportManifest;
      expect(manifest).toMatchObject({ zips: ready.files, workspaceId });
      expect(manifest.tables.map(({ name }) => name)).toEqual(
        workspaceTables().map(({ name }) => name),
      );
      for (const table of manifest.tables) {
        const lines = table.files.flatMap(({ zip, file }) =>
          (zips[zip - 1]?.get(file) ?? "").split("\n").filter((line) => line !== ""),
        );
        expect(lines, table.name).toHaveLength(table.rows);
        expect(new Set(lines).size, table.name).toBe(lines.length);
      }
      expect(manifest.tables.find(({ name }) => name === "contacts")?.rows).toBe(3);
      const missing = `/v1/exports/${id}/file?file=${String(ready.files + 1)}`;
      expect((await send("GET", missing, as)).status).toBe(409);
    },
  );

  it("CR-234 a zip delivered twice is written once, and one that failed is written again", async () => {
    const { workspaceId, view } = await asked();
    const { event } = await step(workspaceId);
    await exported(event, env.BLOBS, 1, FEW_ROWS);
    expect((await view()).files).toBe(1);
    expect(await eventsOf(workspaceId, "export.continued")).toHaveLength(1);
    const busy = {
      createMultipartUpload: () => Promise.reject(new TypeError("R2 is busy")),
    } as unknown as R2Bucket;
    expect((await step(workspaceId, FEW_ROWS, busy)).result).toMatchObject({ kind: "retry" });
    expect(await view()).toMatchObject({ status: "pending", files: 1 });
    await step(workspaceId, EXPORT_LIMITS, env.BLOBS, 2);
    expect(await view()).toMatchObject({ status: "ready", files: 2 });
  });

  it("CR-234 a person deleted meanwhile ends the export and takes its zips, the one being written too", async () => {
    const { workspaceId, id, view } = await asked();
    await step(workspaceId);
    const first = `exports/${workspaceId}/${id}.zip`;
    expect(await env.BLOBS.head(first)).not.toBeNull();
    let deleted = false;
    const meanwhile = new Proxy(env.BLOBS, {
      get(bucket, name) {
        if (name === "createMultipartUpload")
          return async (key: string, options?: R2MultipartOptions) => {
            if (!deleted) await deleteExports(runtime(), env.BLOBS, workspaceId);
            deleted = true;
            return await bucket.createMultipartUpload(key, options);
          };
        const value: unknown = Reflect.get(bucket, name);
        return typeof value === "function" ? (value.bind(bucket) as unknown) : value;
      },
    });
    await step(workspaceId, FEW_ROWS, meanwhile);
    expect(deleted).toBe(true);
    expect(await view()).toMatchObject({
      status: "failed",
      failureCode: "data_rights.export_person_deleted",
    });
    expect((await env.BLOBS.list({ prefix: `exports/${workspaceId}/` })).objects).toEqual([]);
  });

  it("CR-234 events stay in the database while an export is being written", async () => {
    const { workspaceId, as } = await asked();
    const workspace = db().forWorkspace(workspaceId);
    await step(workspaceId, EXPORT_LIMITS);
    await workspace.update(outboxEvents, { dispatchedAt: clock.now() }, undefined);
    clock.advance((EVENT_LIVE_DAYS + 1) * MS_PER_DAY);
    const { id } = await (await send("POST", "/v1/exports", as)).json<ExportView>();
    // The database stamps rows with the real time; the test's clock is ahead of it.
    await env.DB.prepare("UPDATE data_exports SET created_at = ? WHERE id = ?")
      .bind(clock.now(), id)
      .run();
    expect(await archiveWorkspace(runtime(), env.BLOBS, workspaceId)).toBe(0);
    // One that never ends holds them only so long.
    clock.advance(EXPORT_HOLDS_EVENTS_HOURS * MS_PER_HOUR + 1);
    expect(await archiveWorkspace(runtime(), env.BLOBS, workspaceId)).toBeGreaterThan(0);
  });
});
