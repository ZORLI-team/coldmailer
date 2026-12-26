// T-069 (CR-095): a workspace export's zip lives EXPORT_RETENTION_DAYS in R2.
// The `export_retention` job of the every-minute Cron Trigger runs at the top
// of each hour, deletes the zips written longer ago and clears their rows'
// object keys, so the download answers "not ready". Fake values only.
import { EXPORT_RETENTION_DAYS } from "@ce/core/constants";
import { MS_PER_HOUR } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { CRON_JOBS } from "../../cron/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import {
  eventsOf,
  exported,
  member,
  provisionedWorkspace,
  quiet,
  send,
  useDataRights,
} from "./fixtures/data-rights.ts";
import { exportExpirer } from "./retention.ts";

useDataRights();

const DAY_MS = 24 * MS_PER_HOUR;

/** A ready export of a new workspace, and when R2 says its zip was written. */
async function readyExport() {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const { id } = await (await send("POST", "/v1/exports", as)).json<{ id: string }>();
  const [event] = await eventsOf(workspaceId, "export.requested");
  if (event === undefined) throw new Error("no export.requested");
  await exported(event);
  const key = `exports/${workspaceId}/${id}.zip`;
  const object = await env.BLOBS.head(key);
  if (object === null) throw new Error("no zip");
  return { as, id, key, uploaded: object.uploaded.getTime() };
}

/** One run of the job at `now`. */
function runAt(now: number) {
  const runtime = createEventRuntime(env, { now: () => now });
  return exportExpirer({ blobs: () => Promise.resolve(env.BLOBS) })(runtime, quiet);
}

/** The first top of an hour at or after `at`. */
function topOfHourFrom(at: number): number {
  return Math.ceil(at / MS_PER_HOUR) * MS_PER_HOUR;
}

describe("export file lifetime", () => {
  it("CL-SEC-05 deletes an export's zip after EXPORT_RETENTION_DAYS and marks its row", async () => {
    const { as, id, key, uploaded } = await readyExport();
    const expiry = uploaded + EXPORT_RETENTION_DAYS * DAY_MS;
    // Within the lifetime nothing goes.
    expect(await runAt(topOfHourFrom(expiry) - MS_PER_HOUR)).toMatchObject({ ran: true });
    expect(await env.BLOBS.head(key)).not.toBeNull();
    expect((await send("GET", `/v1/exports/${id}/file`, as)).status).toBe(200);
    // Outside the top of an hour the job does not even list R2.
    const late = topOfHourFrom(expiry) + MS_PER_HOUR + 60_000;
    expect(await runAt(late)).toEqual({ ran: false, deleted: 0 });
    expect(await env.BLOBS.head(key)).not.toBeNull();
    // At the first top of an hour past the lifetime the zip is deleted.
    const result = await runAt(topOfHourFrom(expiry + 1));
    expect(result.ran).toBe(true);
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(await env.BLOBS.head(key)).toBeNull();
    expect((await send("GET", `/v1/exports/${id}/file`, as)).status).toBe(409);
    // A key that is not an export's is left alone.
    await env.BLOBS.put("exports/notes.txt", "kept");
    await runAt(topOfHourFrom(expiry + DAY_MS));
    expect(await env.BLOBS.head("exports/notes.txt")).not.toBeNull();
  });

  it("CL-SEC-05 runs as export_retention of the every-minute Cron Trigger", () => {
    expect(Object.keys(CRON_JOBS["* * * * *"] ?? {})).toContain("export_retention");
  });
});
