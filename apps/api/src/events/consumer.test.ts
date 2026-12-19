// T-009: the consumer routes by type, handles each event once (AC-F005-2) and
// treats failures by kind (AC-F005-3), with injected failures on local D1.
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, defineErrorCode } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { deadLetters, eq, outboxEvents, processedEvents, settings } from "@ce/db";
import { createExecutionContext, createMessageBatch, getQueueResult } from "cloudflare:test";
import { env } from "cloudflare:workers";
import worker from "../index.ts";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "./fixtures/database.ts";
import { deliver, TOPIC_QUEUE } from "./fixtures/messages.ts";
import { orderPlaced, testRuntime } from "./fixtures/runtime.ts";
import { createHandlerRegistry, type EventHandler } from "./registry.ts";
import { createEventRuntime } from "./runtime.ts";

beforeAll(() => migrate(env.DB));

const REJECTED = defineErrorCode("test_order.out_of_stock", {
  kind: "permanent",
  status: 409,
  description: "The order cannot be filled.",
});
const POISONED = defineErrorCode("test_order.unreadable", {
  kind: "poison",
  status: 500,
  description: "The order cannot be read.",
});

function counting(name: string, fail?: () => Error): EventHandler & { calls: number } {
  const handler = {
    name,
    calls: 0,
    handle() {
      handler.calls += 1;
      const error = fail?.();
      if (error !== undefined) throw error;
    },
  };
  return handler;
}

function lettersOf(test: ReturnType<typeof testRuntime>, event: ReturnType<typeof orderPlaced>) {
  return test.runtime.db
    .forWorkspace(event.workspaceId ?? "")
    .select(deadLetters, { where: eq(deadLetters.eventId, event.id) });
}

describe("the consumer router", () => {
  it("AC-F005-2 runs each handler once and does nothing on redelivery", async () => {
    const first = counting("test.first");
    const second = counting("test.second");
    const test = testRuntime(
      createHandlerRegistry().on("test_order.placed", first).on("test_order.placed", second),
    );
    const event = orderPlaced();
    expect(await deliver(test.runtime, event)).toMatchObject({ acked: true, retried: false });
    expect(await deliver(test.runtime, event, { attempts: 2 })).toMatchObject({ acked: true });
    expect([first.calls, second.calls]).toEqual([1, 1]);
    const processed = await test.runtime.db
      .forWorkspace(event.workspaceId ?? "")
      .select(processedEvents, { where: eq(processedEvents.eventId, event.id) });
    expect(processed.map((row) => row.handler).sort()).toEqual(["test.first", "test.second"]);
  });

  it("AC-F005-2 commits the handler's changes and follow-ups with its processed mark", async () => {
    const test = testRuntime(
      createHandlerRegistry().on("test_order.placed", {
        name: "test.recorder",
        handle(event, context) {
          context.add(
            context.repository.insert(settings, { section: `order_${event.id}`, value: {} }),
          );
          context.emit(
            context.followUp("test_order.rejected", {
              payload: { orderId: event.id, reason: "test" },
            }),
          );
        },
      }),
    );
    const event = orderPlaced();
    await deliver(test.runtime, event);
    await deliver(test.runtime, event);
    const scoped = test.runtime.db.forWorkspace(event.workspaceId ?? "");
    expect(await scoped.select(settings)).toHaveLength(1);
    expect(test.queues.sent.send).toHaveLength(1);
    expect(test.queues.sent.send[0]).toMatchObject({
      type: "test_order.rejected",
      correlationId: event.correlationId,
      causationId: event.id,
      workspaceId: event.workspaceId,
    });
    const [row] = await scoped.select(outboxEvents, {
      where: eq(outboxEvents.id, test.queues.sent.send[0]?.id ?? ""),
    });
    expect(row?.dispatchedAt).not.toBeNull();
  });

  it("acknowledges an event no handler is registered for", async () => {
    const test = testRuntime();
    expect(await deliver(test.runtime, orderPlaced())).toMatchObject({ acked: true });
  });

  it("AC-F005-3 retries a retryable failure on the RETRY_DELAYS_SECONDS schedule", async () => {
    const flaky = counting("test.flaky", () => new AppError(CORE_ERRORS.unavailable));
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", flaky));
    const event = orderPlaced();
    const delays: (number | undefined)[] = [];
    for (let attempts = 1; attempts <= RETRY_DELAYS_SECONDS.length; attempts += 1) {
      const result = await deliver(test.runtime, event, { attempts });
      expect(result).toMatchObject({ acked: false, retried: true });
      delays.push(result.delaySeconds);
    }
    expect(delays).toEqual([...RETRY_DELAYS_SECONDS]);
    expect(await lettersOf(test, event)).toEqual([]);
  });

  it("AC-F005-3 dead-letters a retryable failure once the schedule runs out", async () => {
    const flaky = counting("test.flaky", () => new AppError(CORE_ERRORS.rateLimited));
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", flaky));
    const event = orderPlaced();
    const last = RETRY_DELAYS_SECONDS.length + 1;
    expect(await deliver(test.runtime, event, { attempts: last })).toMatchObject({ acked: true });
    expect(await lettersOf(test, event)).toMatchObject([
      { handler: "test.flaky", errorCode: "dependency.rate_limited", attempts: last },
    ]);
  });

  it("CR-139 waits at least as long as a provider's Retry-After asks, up to the last delay", async () => {
    const asked = 90;
    const busy = counting(
      "test.busy",
      () => new AppError(CORE_ERRORS.rateLimited, { details: { retryAfterSeconds: asked } }),
    );
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", busy));
    const event = orderPlaced();
    expect(await deliver(test.runtime, event)).toMatchObject({
      retried: true,
      delaySeconds: asked,
    });
    const greedy = counting(
      "test.greedy",
      () => new AppError(CORE_ERRORS.rateLimited, { details: { retryAfterSeconds: 10 ** 9 } }),
    );
    const capped = testRuntime(createHandlerRegistry().on("test_order.placed", greedy));
    expect(await deliver(capped.runtime, orderPlaced())).toMatchObject({
      delaySeconds: Math.max(...RETRY_DELAYS_SECONDS),
    });
  });

  it("AC-F005-3 treats an unknown thrown value as retryable", async () => {
    const broken = counting("test.broken", () => new TypeError("boom"));
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", broken));
    const result = await deliver(test.runtime, orderPlaced());
    expect(result).toMatchObject({ retried: true, delaySeconds: RETRY_DELAYS_SECONDS[0] });
    expect(test.logs.join("\n")).not.toMatch(/boom/);
  });

  it("AC-F005-3 acknowledges a permanent failure and emits the handler's follow-up event", async () => {
    const handler: EventHandler = {
      name: "test.fulfil",
      handle: () => {
        throw new AppError(REJECTED);
      },
      onPermanentFailure: (event, error, followUp) => [
        followUp("test_order.rejected", {
          subject: event.id,
          payload: { orderId: event.id, reason: error.code },
        }),
      ],
    };
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", handler));
    const event = orderPlaced();
    expect(await deliver(test.runtime, event)).toMatchObject({ acked: true, retried: false });
    expect(test.queues.sent.send).toMatchObject([
      {
        type: "test_order.rejected",
        subject: event.id,
        correlationId: event.correlationId,
        causationId: event.id,
        payload: { orderId: event.id, reason: "test_order.out_of_stock" },
      },
    ]);
    expect(await lettersOf(test, event)).toEqual([]);
    expect(await deliver(test.runtime, event)).toMatchObject({ acked: true });
    expect(test.queues.sent.send).toHaveLength(1);
  });

  it("AC-F005-3 dead-letters a permanent failure from a handler that declares no follow-up", async () => {
    const strict = counting("test.strict", () => new AppError(REJECTED));
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", strict));
    const event = orderPlaced();
    expect(await deliver(test.runtime, event)).toMatchObject({ acked: true });
    expect(await lettersOf(test, event)).toMatchObject([
      { handler: "test.strict", errorCode: "test_order.out_of_stock", attempts: 1 },
    ]);
  });

  it("AC-F005-3 sends poison straight to dead letters, on the first attempt", async () => {
    const poisoned = counting("test.poisoned", () => new AppError(POISONED));
    const healthy = counting("test.healthy");
    const test = testRuntime(
      createHandlerRegistry().on("test_order.placed", poisoned).on("test_order.placed", healthy),
    );
    const event = orderPlaced();
    expect(await deliver(test.runtime, event)).toMatchObject({ acked: true, retried: false });
    expect(await lettersOf(test, event)).toMatchObject([
      { handler: "test.poisoned", errorCode: "test_order.unreadable", attempts: 1 },
    ]);
    expect(healthy.calls).toBe(1);
    expect(await deliver(test.runtime, event, { attempts: 2 })).toMatchObject({ acked: true });
    expect(poisoned.calls).toBe(1);
  });

  it("AC-F005-3 dead-letters an unreadable message as poison, keeping only ids", async () => {
    const test = testRuntime();
    const workspaceId = newId("ws");
    const id = newId("evt");
    const body = {
      id,
      workspaceId,
      type: "test_order.placed",
      version: 1,
      occurredAt: 1,
      correlationId: newId("cor"),
      payload: { orderId: id, body: "Hello, this is content" },
    };
    expect(await deliver(test.runtime, body)).toMatchObject({ acked: true });
    const [letter] = await test.runtime.db
      .forWorkspace(workspaceId)
      .select(deadLetters, { where: eq(deadLetters.eventId, id) });
    expect(letter).toMatchObject({
      handler: "event_router",
      eventType: "test_order.placed",
      errorCode: "event.malformed_message",
      message: null,
    });
    expect(JSON.stringify(letter)).not.toMatch(/content/);

    expect(await deliver(test.runtime, "not json at all")).toMatchObject({ acked: true });
    const unreadable = await test.runtime.db
      .forInstance()
      .select(deadLetters, { where: eq(deadLetters.handler, "event_router") });
    expect(unreadable.some((row) => row.eventType === null)).toBe(true);
  });

  it("retries the whole message when the runtime itself fails, keeping the correlation id", async () => {
    const test = testRuntime(
      createHandlerRegistry().on("test_order.placed", counting("test.unreached")),
    );
    const event = orderPlaced(null);
    const broken = {
      ...test.runtime,
      db: { ...test.runtime.db, batch: () => Promise.reject(new Error("d1 down")) },
    };
    const result = await deliver(broken, event, { attempts: RETRY_DELAYS_SECONDS.length + 3 });
    expect(result).toMatchObject({ retried: true, delaySeconds: RETRY_DELAYS_SECONDS.at(-1) });
    const line = JSON.parse(test.logs.at(-1) ?? "{}") as Record<string, unknown>;
    expect(line).toMatchObject({ msg: "event message failed", correlationId: event.correlationId });
  });

  it("the Worker exports queue(), which routes a real batch on the Worker's own bindings", async () => {
    const id = newId("evt");
    const batch = createMessageBatch(TOPIC_QUEUE, [
      { id: newId("evt"), timestamp: Date.now(), attempts: 1, body: { id, type: "x" } },
    ]);
    const ctx = createExecutionContext();
    await worker.queue(batch, env);
    expect(await getQueueResult(batch, ctx)).toMatchObject({
      explicitAcks: [batch.messages[0]?.id],
    });
    const [letter] = await createEventRuntime(env)
      .db.forInstance()
      .select(deadLetters, { where: eq(deadLetters.eventId, id) });
    expect(letter).toMatchObject({ handler: "event_router", errorCode: "event.malformed_message" });
  });
});
