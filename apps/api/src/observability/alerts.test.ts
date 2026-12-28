// T-010: the alert check raises alert.raised for unresolved dead letters and
// queue lag (AC-F006-4).
import { DLQ_ALERT_MINUTES, QUEUE_LAG_ALERT_MINUTES } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { deadLetters, eq, outboxEvents, processedEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CRON_JOBS, cronEvery, runCron } from "../cron/index.ts";
import { migrate } from "../events/fixtures/database.ts";
import { deliver } from "../events/fixtures/messages.ts";
import { orderPlaced } from "../events/fixtures/runtime.ts";
import { replayDeadLetter } from "../events/dead-letters.ts";
import { createHandlerRegistry } from "../events/registry.ts";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { MS_PER_MINUTE } from "@ce/core/time";
import { checkAlerts } from "./alerts.ts";
import { observedRuntime, START, type ObservedRuntime } from "./fixtures/runtime.ts";

beforeAll(() => migrate(env.DB));

/** Workspaces the current test wrote to; their rows (and the instance's) are removed after it. */
const used = new Set<ReturnType<typeof newId<"ws">>>();
const workspace = () => {
  const id = newId("ws");
  used.add(id);
  return id;
};

afterEach(async () => {
  const { db } = observedRuntime().runtime;
  const scopes = [db.forInstance(), ...[...used].map((id) => db.forWorkspace(id))];
  await db.batch(
    scopes.flatMap((scope) => [
      scope.delete(outboxEvents),
      scope.delete(deadLetters),
      scope.delete(processedEvents),
    ]),
  );
  used.clear();
});

const DAY_MS = 24 * 60 * MS_PER_MINUTE;
const EVERY_MINUTE = cronEvery(60);

/** Each test starts on its own day, so rows of one test are never in another's window. */
const runtimeOnDay = (day: number) => observedRuntime(undefined, START + day * DAY_MS);

const check = (test: ObservedRuntime, correlationId = newId("cor")) =>
  checkAlerts(test.runtime, createLogger({ correlationId, sink: () => undefined }));

/** A message no handler can read: dead-lettered at once, in `workspaceId`. */
async function deadLetter(test: ObservedRuntime, workspaceId = workspace()) {
  const eventId = newId("evt");
  await deliver(test.runtime, { id: eventId, workspaceId, type: "test_order.unknown" });
  return { eventId, workspaceId };
}

/** Commits events without dispatching them, as if their queue were down. */
async function commitOnly(test: ObservedRuntime, events: ReturnType<typeof orderPlaced>[]) {
  for (const event of events)
    await test.runtime.db
      .forWorkspace(event.workspaceId ?? workspace())
      .unitOfWork()
      .emit(event)
      .commit();
}

const alertsSent = (test: ObservedRuntime) =>
  test.queues.sent.system.filter((event) => event.type === "alert.raised");

describe("the alert check", () => {
  it("AC-F006-4 raises alert.raised once a dead letter stays unresolved past DLQ_ALERT_MINUTES", async () => {
    const test = runtimeOnDay(1);
    await deadLetter(test);
    await deadLetter(test);

    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE - MS_PER_MINUTE);
    expect(await check(test)).toEqual([]);

    test.clock.advance(MS_PER_MINUTE);
    const correlationId = newId("cor");
    expect(await check(test, correlationId)).toEqual([
      { alert: "dead_letters_unresolved", topic: null, count: 2, minutes: DLQ_ALERT_MINUTES },
    ]);
    expect(alertsSent(test)).toMatchObject([
      {
        type: "alert.raised",
        workspaceId: null,
        correlationId,
        payload: { alert: "dead_letters_unresolved", topic: null, count: 2 },
      },
    ]);
    const [row] = await test.runtime.db
      .forInstance()
      .select(outboxEvents, { where: eq(outboxEvents.type, "alert.raised") });
    expect(row?.dispatchedAt).toBe(test.clock.now());

    // Announced once: later checks stay quiet until another dead letter crosses the age.
    test.clock.advance(MS_PER_MINUTE);
    expect(await check(test)).toEqual([]);
    await deadLetter(test);
    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE);
    expect(await check(test)).toMatchObject([
      { alert: "dead_letters_unresolved", count: 3, minutes: DLQ_ALERT_MINUTES * 2 + 1 },
    ]);
  });

  it("AC-F006-4 does not alert for a dead letter replayed before DLQ_ALERT_MINUTES", async () => {
    const handlers = createHandlerRegistry().on("test_order.placed", {
      name: "test.poisoned",
      handle() {
        throw new AppError(CORE_ERRORS.malformedMessage);
      },
    });
    const test = observedRuntime(handlers, START + 2 * DAY_MS);
    const event = orderPlaced(workspace());
    await deliver(test.runtime, event);
    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE - MS_PER_MINUTE);
    await replayDeadLetter(
      test.runtime,
      {
        workspaceId: event.workspaceId,
        eventId: event.id,
        handler: "test.poisoned",
        correlationId: newId("cor"),
      },
      createLogger({ correlationId: "cor_test", sink: () => undefined }),
    );
    test.clock.advance(MS_PER_MINUTE);
    expect(await check(test)).toEqual([]);
  });

  it("AC-F006-4 raises queue_lag per topic once events wait QUEUE_LAG_ALERT_MINUTES for their queue", async () => {
    const test = runtimeOnDay(3);
    test.queues.failing = true;
    await commitOnly(test, [orderPlaced(workspace()), orderPlaced(workspace())]);

    test.clock.advance(QUEUE_LAG_ALERT_MINUTES * MS_PER_MINUTE - MS_PER_MINUTE);
    await runCron(test.runtime, EVERY_MINUTE).catch(() => undefined);
    expect(await check(test)).toEqual([]);

    test.clock.advance(MS_PER_MINUTE);
    expect(await check(test)).toEqual([
      { alert: "queue_lag", topic: "mail", count: 2, minutes: QUEUE_LAG_ALERT_MINUTES },
    ]);
    // The queue is down, so the alert waits in the outbox for the sweeper.
    const raised = await test.runtime.db
      .forInstance()
      .select(outboxEvents, { where: eq(outboxEvents.type, "alert.raised") });
    expect(raised).toMatchObject([
      { payload: { alert: "queue_lag", topic: "mail", count: 2 }, dispatchedAt: null },
    ]);

    // Once per backlog, not every minute while it lasts.
    test.clock.advance(MS_PER_MINUTE);
    await commitOnly(test, [orderPlaced(workspace())]);
    expect(await check(test)).toEqual([]);

    // Delivered: no backlog, nothing to raise.
    test.queues.failing = false;
    test.clock.advance(MS_PER_MINUTE);
    await runCron(test.runtime, EVERY_MINUTE);
    test.clock.advance(QUEUE_LAG_ALERT_MINUTES * MS_PER_MINUTE);
    expect(await check(test)).toEqual([]);
    expect(alertsSent(test)).toMatchObject([{ payload: { alert: "queue_lag", topic: "mail" } }]);
  });

  it("AC-F006-4 runs every minute from cron, next to the outbox sweep", async () => {
    expect(Object.keys(CRON_JOBS[EVERY_MINUTE] ?? {})).toEqual([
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
    const test = runtimeOnDay(4);
    await deadLetter(test);
    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE);
    await runCron(test.runtime, EVERY_MINUTE);
    expect(alertsSent(test)).toMatchObject([
      { payload: { alert: "dead_letters_unresolved", count: 1 } },
    ]);
    expect(test.logs).toContainEqual(
      expect.objectContaining({ level: "warn", msg: "alert raised", job: "alert_check" }),
    );
  });

  it("CR-223 a check that did not run for a while still tells what crossed the age meanwhile", async () => {
    const test = runtimeOnDay(9);
    await deadLetter(test);
    test.clock.advance((DLQ_ALERT_MINUTES + 7) * MS_PER_MINUTE);
    expect(await check(test)).toMatchObject([{ alert: "dead_letters_unresolved", count: 1 }]);
    test.clock.advance(MS_PER_MINUTE);
    expect(await check(test)).toEqual([]);
  });

  it("CR-223 a dead letter sent again that fails again is told again", async () => {
    const handlers = createHandlerRegistry().on("test_order.placed", {
      name: "test.poisoned",
      handle() {
        throw new AppError(CORE_ERRORS.malformedMessage);
      },
    });
    const test = observedRuntime(handlers, START + 10 * DAY_MS);
    const workspaceId = workspace();
    const event = orderPlaced(workspaceId, newId("cor"));
    await commitOnly(test, [event]);
    await deliver(test.runtime, event);
    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE);
    const told = (await check(test)).filter((each) => each.alert === "dead_letters_unresolved");
    expect(told).toHaveLength(1);
    const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
    await replayDeadLetter(
      test.runtime,
      {
        ...{ workspaceId, eventId: event.id, handler: "test.poisoned" },
        correlationId: newId("cor"),
      },
      logger,
    );
    await deliver(test.runtime, event);
    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE);
    const again = (await check(test)).filter((each) => each.alert === "dead_letters_unresolved");
    expect(again).toMatchObject([{ count: 1 }]);
  });
});
