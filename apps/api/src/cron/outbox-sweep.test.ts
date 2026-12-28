// T-009: the outbox sweeper delivers what a stopped Worker left unsent (AC-F005-1).
import { OUTBOX_SWEEP_SECONDS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { eq, outboxEvents } from "@ce/db";
import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../index.ts";
import { migrate } from "../events/fixtures/database.ts";
import { orderPlaced, testRuntime, type TestRuntime } from "../events/fixtures/runtime.ts";
import { QUEUE_SEND_BATCH_MESSAGES } from "../events/queues.ts";
import { CRON_JOBS, cronEvery, handleScheduled, runCron } from "./index.ts";

beforeAll(() => migrate(env.DB));

const SWEEP_MS = OUTBOX_SWEEP_SECONDS * 1000;
const EVERY_SWEEP = cronEvery(OUTBOX_SWEEP_SECONDS);

/** Commits events without dispatching them, as if the Worker stopped right after the commit. */
async function commitOnly(test: TestRuntime, events: ReturnType<typeof orderPlaced>[]) {
  for (const event of events) {
    const { db } = test.runtime;
    const scoped =
      event.workspaceId === null ? db.forInstance() : db.forWorkspace(event.workspaceId);
    await scoped.unitOfWork().emit(event).commit();
  }
}

describe("the outbox sweeper", () => {
  it("AC-F005-1 delivers an event committed by a Worker that stopped before dispatching it", async () => {
    const test = testRuntime();
    const event = orderPlaced();
    await commitOnly(test, [event]);

    test.clock.advance(SWEEP_MS - 1);
    await runCron(test.runtime, EVERY_SWEEP);
    expect(test.queues.sent.mail.filter((each) => each.id === event.id)).toEqual([]);

    test.clock.advance(1);
    await runCron(test.runtime, EVERY_SWEEP);
    expect(test.queues.sent.mail.filter((each) => each.id === event.id)).toHaveLength(1);
    const scoped = test.runtime.db.forWorkspace(event.workspaceId ?? "");
    const [row] = await scoped.select(outboxEvents, { where: eq(outboxEvents.id, event.id) });
    expect(row?.dispatchedAt).toBe(test.clock.now());

    await runCron(test.runtime, EVERY_SWEEP);
    expect(test.queues.sent.mail.filter((each) => each.id === event.id)).toHaveLength(1);
  });

  it("AC-F005-1 sweeps every workspace and the instance, page by page", async () => {
    const test = testRuntime();
    const events = [
      ...Array.from({ length: QUEUE_SEND_BATCH_MESSAGES }, () => orderPlaced()),
      orderPlaced(null),
      orderPlaced(newId("ws")),
    ];
    await commitOnly(test, events);
    test.clock.advance(SWEEP_MS);
    await runCron(test.runtime, EVERY_SWEEP);
    const sent = new Set(test.queues.sent.mail.map((each) => each.id));
    for (const event of events) expect(sent.has(event.id)).toBe(true);
    expect(await test.runtime.outbox.unsent({ createdBefore: test.clock.now(), limit: 1 })).toEqual(
      [],
    );
  });

  it("CR-139 marks a full page of one workspace's events sent, within D1's bound values", async () => {
    const test = testRuntime();
    const workspaceId = newId("ws");
    const events = Array.from({ length: QUEUE_SEND_BATCH_MESSAGES }, () =>
      orderPlaced(workspaceId),
    );
    await commitOnly(test, events);
    test.clock.advance(SWEEP_MS);
    await runCron(test.runtime, EVERY_SWEEP);
    const rows = await test.runtime.db.forWorkspace(workspaceId).select(outboxEvents);
    expect(rows.filter((row) => row.dispatchedAt === null)).toEqual([]);
    expect(rows).toHaveLength(QUEUE_SEND_BATCH_MESSAGES);
  });

  it("AC-F005-1 leaves rows unsent when the queue refuses, and the cron run fails", async () => {
    const test = testRuntime();
    const event = orderPlaced();
    await commitOnly(test, [event]);
    test.clock.advance(SWEEP_MS);
    test.queues.failing = true;
    await expect(runCron(test.runtime, EVERY_SWEEP)).rejects.toMatchObject({
      code: "dependency.unavailable",
    });
    expect(test.logs.join("\n")).toMatch(/cron job failed/);
    test.queues.failing = false;
    await runCron(test.runtime, EVERY_SWEEP);
    expect(test.queues.sent.mail.map((each) => each.id)).toContain(event.id);
  });

  it("runs every OUTBOX_SWEEP_SECONDS, and a cron run starts its own correlation id", async () => {
    expect(EVERY_SWEEP).toBe("* * * * *");
    expect(cronEvery(OUTBOX_SWEEP_SECONDS * 5)).toBe("*/5 * * * *");
    // The alert check (T-010) shares the every-minute schedule.
    expect(Object.keys(CRON_JOBS[EVERY_SWEEP] ?? {})).toEqual([
      "alert_check",
      "outbox_sweep",
      "domain_recheck",
      "placement_checks",
      "approval_reminders",
      "auto_approval",
      "follow_ups",
      "tasks",
      "stored_stages",
      "table_statistics",
      "unattended_tasks",
      "tracking_domains",
      "tracking_retention",
      "webhook_retries",
      "webhook_retention",
      "export_retention",
      "event_archive",
      "event_retention",
      "archived_workspace_purge",
    ]);
    const test = testRuntime();
    await commitOnly(test, [orderPlaced()]);
    test.clock.advance(SWEEP_MS);
    await handleScheduled({ cron: EVERY_SWEEP }, env, {
      producers: test.queues.producers,
      now: () => test.clock.now(),
      logSink: (_level, line) => test.logs.push(line),
    });
    const line = test.logs
      .map((each) => JSON.parse(each) as Record<string, unknown>)
      .find((each) => each["msg"] === "outbox sweep sent unsent events");
    expect(line).toMatchObject({ msg: "outbox sweep sent unsent events", job: "outbox_sweep" });
    expect(line?.["correlationId"]).toMatch(/^cor_/);
  });

  it("the Worker exports scheduled(), which ignores a schedule with no jobs", async () => {
    await expect(
      worker.scheduled(createScheduledController({ cron: "0 0 1 1 *" }), env),
    ).resolves.toBeUndefined();
  });
});
