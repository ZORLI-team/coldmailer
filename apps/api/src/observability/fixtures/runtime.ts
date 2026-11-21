/** An event runtime on local D1 that also records handler metric points. */
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import { recordingQueues, type RecordingQueues } from "../../events/fixtures/queues.ts";
import { createHandlerRegistry, type HandlerRegistry } from "../../events/registry.ts";
import type { HandlerRunPoint } from "../metrics.ts";

export const START = Date.UTC(2026, 10, 15);

export interface ObservedRuntime {
  runtime: EventRuntime;
  queues: RecordingQueues;
  clock: FakeClock;
  points: HandlerRunPoint[];
  logs: Record<string, unknown>[];
}

export function observedRuntime(
  handlers: HandlerRegistry = createHandlerRegistry(),
  start: number = START,
): ObservedRuntime {
  const queues = recordingQueues();
  const clock = new FakeClock(start);
  const points: HandlerRunPoint[] = [];
  const logs: Record<string, unknown>[] = [];
  const runtime = createEventRuntime(env, {
    producers: queues.producers,
    handlers,
    now: () => clock.now(),
    metrics: { handlerRun: (point) => void points.push(point) },
    logSink: (_level, line) => void logs.push(JSON.parse(line) as Record<string, unknown>),
  });
  return { runtime, queues, clock, points, logs };
}
