// CR-123 DATA-2: an archived workspace's data is kept untouched for
// ARCHIVED_WORKSPACE_RETENTION_DAYS, then the purge job deletes its rows,
// its instance-wide index rows and its R2 objects, and its record last,
// with an instance audit entry. Other workspaces and active ones are kept.
import { ARCHIVED_WORKSPACE_RETENTION_DAYS } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { auditLog, eq, offers, sequenceAddresses } from "@ce/db";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../events/fixtures/database.ts";
import { testRuntime, type TestRuntime } from "../events/fixtures/runtime.ts";
import { activeWorkspaceId, applyAction } from "../platform/provisioning/index.ts";
import { workspaceRecord } from "../platform/provisioning/records.ts";
import { archivedWorkspacePurge } from "./archived-purge.ts";

beforeAll(() => migrate(env.DB));

const MS_PER_DAY = 86_400_000;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });

function buildBaseId(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** A provisioned workspace with an offer, an address row and two R2 objects. */
async function workspaceWithData(test: TestRuntime) {
  const buildBaseWorkspaceId = buildBaseId();
  const context = (kind: "provision" | "archive") =>
    applyAction(
      {
        runtime: test.runtime,
        logger,
        correlationId: newId("cor"),
        deliveryKey: `test:${crypto.randomUUID()}`,
      },
      { kind, buildBaseWorkspaceId },
    );
  await context("provision");
  const workspaceId = await activeWorkspaceId(test.runtime.db, buildBaseWorkspaceId);
  if (workspaceId === null) throw new Error("not provisioned");
  const { db } = test.runtime;
  await db.batch([
    db.forWorkspace(workspaceId).insert(offers, {
      id: newId("ofr"),
      name: "Retainer audit",
      version: 1,
      answersAdded: 0,
      createdBy: "usr_owner",
      updatedBy: "usr_owner",
    }),
    db.forInstance().insert(sequenceAddresses, {
      addressHash: "hash",
      enrollmentWorkspaceId: workspaceId,
      enrollmentId: newId("enr"),
    }),
  ]);
  await env.BLOBS.put(`raw/${workspaceId}/${newId("msg")}.eml`, "raw");
  await env.BLOBS.put(`exports/${workspaceId}/${newId("evt")}.zip`, "zip");
  return { workspaceId, archive: () => context("archive") };
}

async function leftOf(test: TestRuntime, workspaceId: Id<"ws">) {
  const { db } = test.runtime;
  const [rows, addresses, raw, exported] = await Promise.all([
    db.forWorkspace(workspaceId).select(offers),
    db
      .forInstance()
      .select(sequenceAddresses, {
        where: eq(sequenceAddresses.enrollmentWorkspaceId, workspaceId),
      }),
    env.BLOBS.list({ prefix: `raw/${workspaceId}/` }),
    env.BLOBS.list({ prefix: `exports/${workspaceId}/` }),
  ]);
  return {
    offers: rows.length,
    addresses: addresses.length,
    objects: raw.objects.length + exported.objects.length,
    record: (await workspaceRecord(db, workspaceId)) !== null,
  };
}

/** Runs the job once a minute for an hour, so every workspace is visited once. */
async function runForAnHour(test: TestRuntime) {
  const job = archivedWorkspacePurge({ blobs: () => Promise.resolve(env.BLOBS) });
  for (let minute = 0; minute < MINUTES_PER_HOUR; minute += 1) {
    await job(test.runtime, logger);
    test.clock.advance(MS_PER_MINUTE);
  }
}

describe("purging archived workspaces", () => {
  it("CR-123 DATA-2 keeps an archived workspace untouched until its retention has passed", async () => {
    const test = testRuntime();
    const archived = await workspaceWithData(test);
    const active = await workspaceWithData(test);
    await archived.archive();
    test.clock.advance((ARCHIVED_WORKSPACE_RETENTION_DAYS - 1) * MS_PER_DAY);
    await runForAnHour(test);
    const kept = { offers: 1, addresses: 1, objects: 2, record: true };
    expect(await leftOf(test, archived.workspaceId)).toEqual(kept);
    expect(await leftOf(test, active.workspaceId)).toEqual(kept);
  });

  it("CR-123 DATA-2 then deletes its rows, index rows and R2 objects, and its record last", async () => {
    const test = testRuntime();
    const archived = await workspaceWithData(test);
    const active = await workspaceWithData(test);
    await archived.archive();
    test.clock.advance(ARCHIVED_WORKSPACE_RETENTION_DAYS * MS_PER_DAY);
    await runForAnHour(test);
    expect(await leftOf(test, archived.workspaceId)).toEqual({
      offers: 0,
      addresses: 0,
      objects: 0,
      record: false,
    });
    expect(await leftOf(test, active.workspaceId)).toEqual({
      offers: 1,
      addresses: 1,
      objects: 2,
      record: true,
    });
    const audit = await test.runtime.db
      .forInstance()
      .select(auditLog, { where: eq(auditLog.action, "workspace.purged") });
    expect(audit.map((entry) => entry.subject)).toContain(`workspace:${archived.workspaceId}`);
  });
});
