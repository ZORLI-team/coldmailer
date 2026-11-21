/** An event runtime on local D1 with recording queues, a fake clock and captured logs. */
import { FakeClock } from "@ce/testing/clock";
import { createEvent } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { createEventRuntime, type EventRuntime } from "../runtime.ts";
import { createHandlerRegistry, type HandlerRegistry } from "../registry.ts";
import { ORDER_PLACED } from "./events.ts";
import { recordingQueues, type RecordingQueues } from "./queues.ts";

export interface TestRuntime {
  runtime: EventRuntime;
  queues: RecordingQueues;
  clock: FakeClock;
  handlers: HandlerRegistry;
  logs: string[];
}

export function testRuntime(handlers: HandlerRegistry = createHandlerRegistry()): TestRuntime {
  const queues = recordingQueues();
  const clock = new FakeClock(Date.UTC(2026, 10, 15));
  const logs: string[] = [];
  const runtime = createEventRuntime(env, {
    producers: queues.producers,
    handlers,
    now: () => clock.now(),
    logSink: (_level, line) => logs.push(line),
  });
  return { runtime, queues, clock, handlers, logs };
}

export function orderPlaced(
  workspaceId: Id<"ws"> | null = newId("ws"),
  correlationId: string = newId("cor"),
) {
  return createEvent(ORDER_PLACED, {
    workspaceId,
    correlationId,
    subject: null,
    payload: { orderId: newId("evt") },
  });
}
