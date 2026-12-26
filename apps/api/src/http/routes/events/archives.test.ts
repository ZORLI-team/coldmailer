// CR-231: events older than EVENT_LIVE_DAYS leave the database for files in
// R2 and stay readable: listed by file, one by one by id, and in the export.
// What is still owed stays, files go after EVENT_RETENTION_DAYS, and another
// workspace sees none of it.
import {
  EVENT_ARCHIVE_ROWS,
  EVENT_LIVE_DAYS,
  EVENT_PURGE_HOUR_UTC,
  EVENT_RETENTION_DAYS,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { MINUTES_PER_HOUR, MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";
import { deadLetters, eventArchives, outboxEvents, settings } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { WORKSPACE_BLOBS } from "../../../config/index.ts";
import { archiveWorkspace, eventArchiver } from "../../../cron/event-archive.ts";
import { archivePart } from "../../../events/archive.ts";
import { testRuntime } from "../../../events/fixtures/runtime.ts";
import { DIRECTORY_SECTION_PREFIX } from "../../../platform/provisioning/records.ts";
import { errorOf } from "../../fixtures/http.ts";
import { call, useExplorer, type Detail } from "./fixtures/explorer.ts";
import type { EventRecord } from "./schemas.ts";

useExplorer();

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });

interface Files {
  items: { id: string; events: number; from: string; until: string }[];
  nextCursor: string | null;
}
interface Events {
  items: EventRecord[];
  nextCursor: string | null;
}

/** A workspace with old events (a cause and its effect among them), one owed, one failed, one recent. */
async function workspaceWithEvents() {
  const test = testRuntime();
  const workspaceId = newId("ws");
  const workspace = test.runtime.db.forWorkspace(workspaceId);
  const event = (changes: object = {}) => ({
    id: test.runtime.newId("evt"),
    type: "test.happened",
    version: 1,
    occurredAt: test.runtime.now(),
    subject: null as string | null,
    actor: null,
    correlationId: newId("cor"),
    causationId: null as string | null,
    payload: { n: 1 },
    dispatchedAt: test.runtime.now() as number | null,
    ...changes,
  });
  const cause = event();
  test.clock.advance(MS_PER_MINUTE);
  const effect = event({
    type: "test.followed",
    correlationId: cause.correlationId,
    causationId: cause.id,
  });
  const owed = event({ dispatchedAt: null });
  const failed = event();
  await workspace.insert(outboxEvents, { ...cause, createdAt: cause.occurredAt } as never);
  await test.runtime.db.batch([
    ...[effect, owed, failed].map((row) => workspace.insert(outboxEvents, row)),
    workspace.insert(deadLetters, {
      eventId: failed.id,
      handler: "h",
      eventType: failed.type,
      errorCode: "x",
      errorMessage: "x",
      attempts: 3,
      firstFailedAt: test.runtime.now(),
      lastFailedAt: test.runtime.now(),
      message: null,
    }),
  ]);
  test.clock.advance((EVENT_LIVE_DAYS + 1) * MS_PER_DAY);
  const recent = event();
  await workspace.insert(outboxEvents, recent);
  return { test, workspaceId, workspace, cause, effect, owed, failed, recent, event };
}

const read = async <Answer>(path: string, workspaceId: string) => {
  const response = await call(path, workspaceId);
  expect(response.status).toBe(200);
  return await response.json<Answer>();
};

describe("events that left the database", () => {
  it("CR-231 move to a file after EVENT_LIVE_DAYS, except what is owed, failed or recent", async () => {
    const { test, workspaceId, workspace, cause, effect, owed, failed, recent } =
      await workspaceWithEvents();
    expect(await archiveWorkspace(test.runtime, env.BLOBS, workspaceId)).toBe(2);
    const left = (await workspace.select(outboxEvents)).map(({ id }) => id).sort();
    expect(left).toEqual([owed.id, failed.id, recent.id].sort());

    const files = await read<Files>("/v1/events/archives", workspaceId);
    expect(files).toMatchObject({ items: [{ events: 2 }], nextCursor: null });
    const path = `/v1/events/archives/${files.items[0]?.id ?? ""}`;
    const all = await read<Events>(path, workspaceId);
    expect(all.items.map(({ id }) => id)).toEqual([effect.id, cause.id]);
    expect(all.items[1]).toMatchObject({ payload: cause.payload, workspaceId });

    const first = await read<Events>(`${path}?limit=1`, workspaceId);
    expect(first.items.map(({ id }) => id)).toEqual([effect.id]);
    const second = await read<Events>(
      `${path}?limit=1&cursor=${first.nextCursor ?? ""}`,
      workspaceId,
    );
    expect(second).toMatchObject({ items: [{ id: cause.id }], nextCursor: null });
    const typed = await read<Events>(`${path}?type=test.followed`, workspaceId);
    expect(typed.items.map(({ id }) => id)).toEqual([effect.id]);

    // Running again finds nothing more to move.
    expect(await archiveWorkspace(test.runtime, env.BLOBS, workspaceId)).toBe(0);
  });

  it("CR-231 one is found by its id, with what it caused; not by another workspace", async () => {
    const { test, workspaceId, cause, effect } = await workspaceWithEvents();
    await archiveWorkspace(test.runtime, env.BLOBS, workspaceId);
    const detail = await read<Detail>(`/v1/events/${cause.id}`, workspaceId);
    expect(detail.event).toMatchObject({ id: cause.id, type: cause.type });
    expect(detail.followUps.map(({ id }) => id)).toEqual([effect.id]);

    const other = newId("ws");
    expect((await call(`/v1/events/${cause.id}`, other)).status).toBe(404);
    expect((await read<Files>("/v1/events/archives", other)).items).toEqual([]);
    const { items } = await read<Files>("/v1/events/archives", workspaceId);
    const foreign = await call(`/v1/events/archives/${items[0]?.id ?? ""}`, other);
    expect(foreign.status).toBe(404);
    expect(await errorOf(foreign)).toMatchObject({ code: "event_archive.not_found" });
  });

  it("CR-231 a list by time finds the files that hold it, and a wrong cursor is refused", async () => {
    const { test, workspaceId, effect } = await workspaceWithEvents();
    await archiveWorkspace(test.runtime, env.BLOBS, workspaceId);
    const at = new Date(effect.occurredAt).toISOString();
    const after = new Date(effect.occurredAt + MS_PER_DAY).toISOString();
    const within = await read<Files>(`/v1/events/archives?since=${at}`, workspaceId);
    expect(within.items).toHaveLength(1);
    expect((await read<Files>(`/v1/events/archives?since=${after}`, workspaceId)).items).toEqual(
      [],
    );
    const refused = await call(
      `/v1/events/archives/${within.items[0]?.id ?? ""}?cursor=${newId("evt")}`,
      workspaceId,
    );
    expect(refused.status).toBe(400);
  });

  it("CR-231 when the database refuses, nothing leaves it and no file stays", async () => {
    const { test, workspaceId, workspace } = await workspaceWithEvents();
    const runtime = {
      ...test.runtime,
      db: { ...test.runtime.db, batch: () => Promise.reject(new Error("busy")) },
    };
    const cutoff = test.runtime.now() - EVENT_LIVE_DAYS * MS_PER_DAY;
    await expect(archivePart(runtime, env.BLOBS, workspace, cutoff, [])).rejects.toThrow("busy");
    expect(await workspace.select(outboxEvents)).toHaveLength(5);
    const files = await env.BLOBS.list({ prefix: `${WORKSPACE_BLOBS.events}${workspaceId}/` });
    expect(files.objects).toEqual([]);
  });

  it("CR-231 more than one file's worth goes in one run; files go after EVENT_RETENTION_DAYS", async () => {
    const { test, workspaceId, workspace, event } = await workspaceWithEvents();
    await test.runtime.db.forInstance().insert(settings, {
      section: `${DIRECTORY_SECTION_PREFIX}archive`,
      value: { workspaceId },
      updatedBy: null,
    });
    await test.runtime.db.batch(
      workspace.insertMany(
        outboxEvents,
        Array.from({ length: EVENT_ARCHIVE_ROWS }, () => event()),
      ),
    );
    const job = eventArchiver({ blobs: () => Promise.resolve(env.BLOBS) });
    const runHour = async (days: number) => {
      const start = Math.floor(test.runtime.now() / MS_PER_DAY + days) * MS_PER_DAY;
      const total = { archived: 0, expired: 0 };
      for (let minute = 0; minute < MINUTES_PER_HOUR; minute += 1) {
        const at = start + EVENT_PURGE_HOUR_UTC * MS_PER_HOUR + minute * MS_PER_MINUTE;
        test.clock.advance(at - test.runtime.now());
        const { archived, expired } = await job(test.runtime, logger);
        total.archived += archived;
        total.expired += expired;
      }
      return total;
    };
    // The recent one of the fixture is old by now too.
    const moved = await runHour(EVENT_LIVE_DAYS + 2);
    expect(moved).toEqual({ archived: EVENT_ARCHIVE_ROWS + 3, expired: 0 });
    expect(await workspace.select(eventArchives)).toHaveLength(2);

    expect(await runHour(EVENT_RETENTION_DAYS)).toEqual({ archived: 0, expired: moved.archived });
    expect(await workspace.select(eventArchives)).toEqual([]);
    const files = await env.BLOBS.list({ prefix: `${WORKSPACE_BLOBS.events}${workspaceId}/` });
    expect(files.objects).toEqual([]);
  });
});
