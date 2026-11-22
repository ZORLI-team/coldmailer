// T-010: each handler run writes a metric point to Analytics Engine (AC-F006-3).
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../events/fixtures/database.ts";
import { deliver } from "../events/fixtures/messages.ts";
import { recordingQueues } from "../events/fixtures/queues.ts";
import { orderPlaced } from "../events/fixtures/runtime.ts";
import { createHandlerRegistry, type EventHandler } from "../events/registry.ts";
import { createEventRuntime } from "../events/runtime.ts";
import { observedRuntime } from "./fixtures/runtime.ts";
import {
  analyticsMetrics,
  handlerRunDataPoint,
  INSTANCE_SCOPE,
  type HandlerRunPoint,
} from "./metrics.ts";

beforeAll(() => migrate(env.DB));

const LAG_MS = 2_500;
const WORK_MS = 40;

/** A handler that takes WORK_MS on the fake clock, then throws `error` if one is given. */
function timed(name: string, advance: (ms: number) => void, error?: AppError): EventHandler {
  return {
    name,
    handle() {
      advance(WORK_MS);
      if (error !== undefined) throw error;
    },
  };
}

describe("handler metrics", () => {
  it("AC-F006-3 writes one point per handler run with type, handler, outcome and duration", async () => {
    const handlers = createHandlerRegistry();
    const test = observedRuntime(handlers);
    const advance = (ms: number) => {
      test.clock.advance(ms);
    };
    handlers
      .on("test_order.placed", timed("test.works", advance))
      .on("test_order.placed", timed("test.flaky", advance, new AppError(CORE_ERRORS.unavailable)));
    const event = orderPlaced();
    test.clock.set(event.occurredAt + LAG_MS);

    await deliver(test.runtime, event);
    expect(test.points).toEqual([
      {
        type: "test_order.placed",
        version: 1,
        handler: "test.works",
        outcome: "processed",
        workspaceId: event.workspaceId,
        durationMs: expect.any(Number) as number,
        lagMs: LAG_MS,
        attempts: 1,
        errorCode: undefined,
      },
      expect.objectContaining({ handler: "test.flaky", outcome: "retry", attempts: 1 }),
    ]);
    expect(test.points[0]?.durationMs).toBeGreaterThanOrEqual(WORK_MS);
    expect(test.points[1]?.lagMs).toBeGreaterThan(LAG_MS);

    // Redelivered: the processed handler is skipped; the flaky one runs out of retries.
    test.points.length = 0;
    await deliver(test.runtime, event, { attempts: RETRY_DELAYS_SECONDS.length + 1 });
    expect(test.points.map(({ handler, outcome }) => ({ handler, outcome }))).toEqual([
      { handler: "test.works", outcome: "skipped" },
      { handler: "test.flaky", outcome: "dead_lettered" },
    ]);
  });

  it("AC-F006-3 records a permanent failure with a follow-up as followed_up", async () => {
    const handlers = createHandlerRegistry();
    const test = observedRuntime(handlers);
    handlers.on("test_order.placed", {
      name: "test.rejecting",
      handle() {
        throw new AppError(CORE_ERRORS.invalidInput);
      },
      onPermanentFailure: (event, _error, followUp) => [
        followUp("test_order.rejected", {
          payload: { orderId: event.payload["orderId"], reason: "invalid" },
        }),
      ],
    });
    await deliver(test.runtime, orderPlaced());
    expect(test.points).toMatchObject([{ handler: "test.rejecting", outcome: "followed_up" }]);
  });

  it("AC-F006-3 records a run the runtime itself failed as failed, with its error code", async () => {
    const points: HandlerRunPoint[] = [];
    const handlers = createHandlerRegistry().on("test_order.placed", {
      name: "test.unreached",
      handle: () => undefined,
    });
    // A database that is down: the processed_events check throws before the handler runs.
    const down = {
      prepare: () => {
        throw new AppError(CORE_ERRORS.unavailable);
      },
      batch: () => Promise.reject(new AppError(CORE_ERRORS.unavailable)),
    } as unknown as D1Database;
    const runtime = createEventRuntime(
      { ...env, DB: down },
      {
        handlers,
        producers: recordingQueues().producers,
        metrics: { handlerRun: (point) => void points.push(point) },
        logSink: () => undefined,
      },
    );
    const outcome = await deliver(runtime, orderPlaced());
    expect(outcome.retried).toBe(true);
    expect(points).toMatchObject([
      { handler: "test.unreached", outcome: "failed", errorCode: "dependency.unavailable" },
    ]);
  });

  it("AC-F006-3 lays the point out for Analytics Engine: type index, blobs and doubles", () => {
    const point = {
      type: "message.received",
      version: 2,
      handler: "inbox.thread_updater",
      outcome: "processed" as const,
      workspaceId: null,
      durationMs: 12,
      lagMs: 340,
      attempts: 1,
    };
    expect(handlerRunDataPoint(point)).toEqual({
      indexes: ["message.received"],
      blobs: ["message.received", "inbox.thread_updater", "processed", INSTANCE_SCOPE, ""],
      doubles: [12, 340, 1, 2],
    });
    expect(handlerRunDataPoint({ ...point, durationMs: -1, lagMs: -5 }).doubles).toEqual([
      0, 0, 1, 2,
    ]);
  });

  it("AC-F006-3 writes to the METRICS dataset, and a dataset that throws never fails the run", async () => {
    const written: AnalyticsEngineDataPoint[] = [];
    const lines: string[] = [];
    const logger = createLogger({
      correlationId: "cor_test",
      sink: (_l, line) => lines.push(line),
    });
    const point = {
      type: "test_order.placed",
      version: 1,
      handler: "test.works",
      outcome: "processed" as const,
      workspaceId: null,
      durationMs: 1,
      lagMs: 1,
      attempts: 1,
    };
    analyticsMetrics({
      writeDataPoint: (data) => {
        written.push(data ?? {});
      },
    }).handlerRun(point, logger);
    expect(written).toEqual([handlerRunDataPoint(point)]);

    analyticsMetrics({
      writeDataPoint: () => {
        throw new Error("dataset unavailable");
      },
    }).handlerRun(point, logger);
    expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toMatchObject([
      { level: "warn", msg: "handler metric not written", handler: "test.works" },
    ]);

    // The Worker's own runtime writes to the METRICS binding of wrangler.jsonc.
    const handlers = createHandlerRegistry().on("test_order.placed", {
      name: "test.works",
      handle: () => undefined,
    });
    const runtime = createEventRuntime(env, { handlers, logSink: () => undefined });
    expect(await deliver(runtime, orderPlaced())).toMatchObject({ acked: true });
  });
});
