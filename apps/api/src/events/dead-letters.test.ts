// T-009: dead letters keep handler, error, attempts and times, and replay with
// the original event id (AC-F005-4); the dead-letter queue consumer.
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { deadLetters, eq, outboxEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { replayDeadLetter } from "./dead-letters.ts";
import { migrate } from "./fixtures/database.ts";
import { DEAD_LETTER_QUEUE, deliver } from "./fixtures/messages.ts";
import { orderPlaced, testRuntime } from "./fixtures/runtime.ts";
import { createHandlerRegistry, type EventHandler } from "./registry.ts";

beforeAll(() => migrate(env.DB));

const quiet = createLogger({ correlationId: "cor_test", sink: () => undefined });

/** A handler that fails with `error` while `state.failing` is true. */
function switchable(name: string, error: AppError) {
  const state = { failing: true, calls: 0 };
  const handler: EventHandler = {
    name,
    handle() {
      state.calls += 1;
      if (state.failing) throw error;
    },
  };
  return { handler, state };
}

describe("dead letters", () => {
  it("AC-F005-4 stores handler, error, attempts and times, and emits dead_letter.created", async () => {
    const { handler } = switchable("test.flaky", new AppError(CORE_ERRORS.unavailable));
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", handler));
    const event = orderPlaced();
    const attempts = RETRY_DELAYS_SECONDS.length + 1;
    await deliver(test.runtime, event, { attempts });

    const scoped = test.runtime.db.forWorkspace(event.workspaceId ?? "");
    const [letter] = await scoped.select(deadLetters, { where: eq(deadLetters.eventId, event.id) });
    expect(letter).toMatchObject({
      eventId: event.id,
      handler: "test.flaky",
      eventType: "test_order.placed",
      errorCode: "dependency.unavailable",
      errorMessage: "An outside service is not answering.",
      attempts,
      firstFailedAt: test.clock.now(),
      lastFailedAt: test.clock.now(),
      replayedAt: null,
      message: { id: event.id, type: "test_order.placed", payload: event.payload },
    });
    expect(test.queues.sent.system).toMatchObject([
      {
        type: "dead_letter.created",
        subject: event.id,
        workspaceId: event.workspaceId,
        correlationId: event.correlationId,
        causationId: event.id,
        payload: {
          eventId: event.id,
          eventType: "test_order.placed",
          handler: "test.flaky",
          errorCode: "dependency.unavailable",
          attempts,
        },
      },
    ]);
    const created = await scoped.select(outboxEvents, {
      where: eq(outboxEvents.type, "dead_letter.created"),
    });
    expect(created).toHaveLength(1);
  });

  it("AC-F005-4 replays with the original event id; only the failed handler runs again", async () => {
    const { handler: failed, state } = switchable(
      "test.poisoned",
      new AppError(CORE_ERRORS.malformedMessage),
    );
    const { handler: healthy, state: healthyState } = switchable(
      "test.healthy",
      new AppError(CORE_ERRORS.unavailable),
    );
    healthyState.failing = false;
    const test = testRuntime(
      createHandlerRegistry().on("test_order.placed", failed).on("test_order.placed", healthy),
    );
    const event = orderPlaced();
    await deliver(test.runtime, event);
    expect([state.calls, healthyState.calls]).toEqual([1, 1]);

    state.failing = false;
    test.clock.advance(1000);
    const replayCorrelation = newId("cor");
    const replayed = await replayDeadLetter(
      test.runtime,
      {
        workspaceId: event.workspaceId,
        eventId: event.id,
        handler: "test.poisoned",
        correlationId: replayCorrelation,
        actor: newId("usr"),
      },
      quiet,
    );
    expect(replayed).toMatchObject({ id: event.id, correlationId: event.correlationId });
    expect(test.queues.sent.mail.map((each) => each.id)).toEqual([event.id]);
    expect(test.queues.sent.system.map((each) => each.type)).toEqual([
      "dead_letter.created",
      "dead_letter.replayed",
    ]);
    expect(test.queues.sent.system[1]).toMatchObject({
      subject: event.id,
      correlationId: replayCorrelation,
      causationId: event.id,
      payload: { eventId: event.id, handler: "test.poisoned" },
    });

    await deliver(test.runtime, test.queues.sent.mail[0]);
    expect([state.calls, healthyState.calls]).toEqual([2, 1]);
    const [letter] = await test.runtime.db
      .forWorkspace(event.workspaceId ?? "")
      .select(deadLetters, { where: eq(deadLetters.eventId, event.id) });
    expect(letter?.replayedAt).toBe(test.clock.now());
  });

  it("AC-F005-4 a replayed event that fails again refreshes its dead letter", async () => {
    const { handler, state } = switchable(
      "test.stubborn",
      new AppError(CORE_ERRORS.malformedMessage),
    );
    const test = testRuntime(createHandlerRegistry().on("test_order.placed", handler));
    const event = orderPlaced();
    await deliver(test.runtime, event);
    const first = test.clock.now();
    test.clock.advance(1000);
    const input = {
      workspaceId: event.workspaceId,
      eventId: event.id,
      handler: "test.stubborn",
      correlationId: newId("cor"),
    };
    await replayDeadLetter(test.runtime, input, quiet);
    await deliver(test.runtime, event, { attempts: 1 });
    expect(state.calls).toBe(2);
    const [letter] = await test.runtime.db
      .forWorkspace(event.workspaceId ?? "")
      .select(deadLetters, { where: eq(deadLetters.eventId, event.id) });
    expect(letter).toMatchObject({
      firstFailedAt: first,
      lastFailedAt: test.clock.now(),
      replayedAt: null,
    });
  });

  it("refuses to replay a dead letter that is missing, in another workspace, or unreadable", async () => {
    const test = testRuntime();
    const missing = {
      workspaceId: newId("ws"),
      eventId: newId("evt"),
      handler: "test.none",
      correlationId: newId("cor"),
    };
    await expect(replayDeadLetter(test.runtime, missing, quiet)).rejects.toMatchObject({
      code: "resource.not_found",
    });

    const workspaceId = newId("ws");
    const id = newId("evt");
    await deliver(test.runtime, { id, workspaceId, type: "test_order.placed" });
    const poison = {
      workspaceId,
      eventId: id,
      handler: "event_router",
      correlationId: newId("cor"),
    };
    await expect(
      replayDeadLetter(test.runtime, { ...poison, workspaceId: newId("ws") }, quiet),
    ).rejects.toMatchObject({ code: "resource.not_found" });
    await expect(replayDeadLetter(test.runtime, poison, quiet)).rejects.toMatchObject({
      code: "dead_letter.not_replayable",
    });
    expect(test.queues.sent.mail).toEqual([]);
  });

  it("AC-F005-4 the dead-letter queue consumer records every handler that had not finished", async () => {
    const { handler: done, state } = switchable("test.done", new AppError(CORE_ERRORS.unavailable));
    state.failing = false;
    const { handler: stuck } = switchable("test.stuck", new AppError(CORE_ERRORS.unavailable));
    const test = testRuntime(
      createHandlerRegistry().on("test_order.placed", done).on("test_order.placed", stuck),
    );
    const event = orderPlaced();
    await deliver(test.runtime, event);

    const result = await deliver(test.runtime, event, { queue: DEAD_LETTER_QUEUE });
    expect(result).toMatchObject({ acked: true, retried: false });
    const letters = await test.runtime.db
      .forWorkspace(event.workspaceId ?? "")
      .select(deadLetters, { where: eq(deadLetters.eventId, event.id) });
    expect(letters).toMatchObject([
      {
        handler: "test.stuck",
        errorCode: "event.retries_exhausted",
        attempts: RETRY_DELAYS_SECONDS.length + 1,
      },
    ]);
    await deliver(test.runtime, event, { queue: DEAD_LETTER_QUEUE });
    expect(
      test.queues.sent.system.filter((each) => each.type === "dead_letter.created"),
    ).toHaveLength(1);

    await deliver(test.runtime, { not: "an event" }, { queue: DEAD_LETTER_QUEUE });
    const router = await test.runtime.db
      .forInstance()
      .select(deadLetters, { where: eq(deadLetters.handler, "event_router") });
    expect(router.length).toBeGreaterThan(0);
  });
});
