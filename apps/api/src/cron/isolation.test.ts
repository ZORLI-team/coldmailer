// CR-139: one cron run stays short and its jobs do not wait on each other, and
// an alert reaches its handlers without waiting on the queues it watches.
import { DLQ_ALERT_MINUTES, OUTBOX_SWEEP_SECONDS } from "@ce/core/constants";
import type { EventEnvelope } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { migrate } from "../events/fixtures/database.ts";
import { deliver } from "../events/fixtures/messages.ts";
import { orderPlaced } from "../events/fixtures/runtime.ts";
import { QUEUE_SEND_BATCH_MESSAGES } from "../events/queues.ts";
import { createHandlerRegistry, type HandlerRegistry } from "../events/registry.ts";
import { alreadyHandled } from "../events/run-handler.ts";
import type { EventRuntime } from "../events/runtime.ts";
import { observedRuntime, START } from "../observability/fixtures/runtime.ts";
import { cronEvery, runCron } from "./index.ts";
import { sweepOutbox } from "./outbox-sweep.ts";

beforeAll(() => migrate(env.DB));

const DAY_MS = 24 * 60 * MS_PER_MINUTE;
const EVERY_MINUTE = cronEvery(OUTBOX_SWEEP_SECONDS);
const quiet = () => createLogger({ correlationId: newId("cor"), sink: () => undefined });

/** A message no handler can read: dead-lettered at once. */
const deadLetter = (runtime: EventRuntime) =>
  deliver(runtime, { id: newId("evt"), workspaceId: newId("ws"), type: "test_order.unknown" });

const onDay = (day: number, handlers?: HandlerRegistry) =>
  observedRuntime(handlers, START + day * DAY_MS);

describe("cron runs", () => {
  it("CR-139 a sweep sends at most its page cap, and the next run takes the rest", async () => {
    const test = onDay(10);
    const workspaceId = newId("ws");
    const uow = test.runtime.db.forWorkspace(workspaceId).unitOfWork();
    for (let index = 0; index <= QUEUE_SEND_BATCH_MESSAGES; index += 1)
      uow.emit(orderPlaced(workspaceId));
    await uow.commit();
    test.clock.advance(OUTBOX_SWEEP_SECONDS * 1000);

    expect(await sweepOutbox(test.runtime, quiet(), 1)).toBe(QUEUE_SEND_BATCH_MESSAGES);
    expect(test.queues.sent.mail).toHaveLength(QUEUE_SEND_BATCH_MESSAGES);
    expect(await sweepOutbox(test.runtime, quiet(), 1)).toBe(1);
    expect(test.queues.sent.mail).toHaveLength(QUEUE_SEND_BATCH_MESSAGES + 1);
  });

  it("CR-139 a slow outbox sweep does not hold up the alert check", async () => {
    const test = onDay(11);
    await deadLetter(test.runtime);
    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE);
    const opened: (() => void)[] = [];
    const gate = new Promise<void>((resolve) => {
      opened.push(resolve);
    });
    const runtime: EventRuntime = {
      ...test.runtime,
      outbox: {
        unsent: async (query) => {
          await gate;
          return test.runtime.outbox.unsent(query);
        },
      },
    };
    const run = runCron(runtime, EVERY_MINUTE);
    await vi.waitFor(() => {
      expect(test.queues.sent.system.map((event) => event.type)).toContain("alert.raised");
    });
    for (const open of opened) open();
    await run;
  });

  it("CR-139 an alert reaches its handlers while the queues are down", async () => {
    const told: EventEnvelope["id"][] = [];
    const handlers = createHandlerRegistry().on("alert.raised", {
      name: "test.alert_teller",
      handle(event) {
        told.push(event.id);
      },
    });
    const test = onDay(12, handlers);
    await deadLetter(test.runtime);
    test.clock.advance(DLQ_ALERT_MINUTES * MS_PER_MINUTE);
    test.queues.failing = true;
    await runCron(test.runtime, EVERY_MINUTE).catch(() => undefined);

    expect(told).toHaveLength(1);
    const queued = test.queues.sent.system.filter((each) => each.type === "alert.raised");
    expect(queued).toEqual([]);
    // The queued copy, once the queue is back, is skipped.
    const event = { id: told[0] ?? newId("evt"), workspaceId: null };
    expect(await alreadyHandled(test.runtime, event, "test.alert_teller")).toBe(true);
  });
});
