/**
 * What the event bus runs with: the database (with the catalog check on every
 * emit, AC-F005-5), the cross-workspace outbox reader for the sweeper, the
 * health reader for the alert check (F-006), the topic producers, the handler
 * registry, handler metrics (Analytics Engine, AC-F006-3), a clock and an id
 * factory. Tests replace any of them.
 */
import { newId as defaultNewId, type IdFactory } from "@ce/core/ids";
import { validateEvent } from "@ce/core/events";
import { createLogger, type Logger, type LogSink } from "@ce/core/logger";
import {
  createDatabase,
  createHealthReader,
  createOutboxReader,
  createTaskReader,
  type Database,
  type HealthReader,
  type OutboxReader,
  type TaskReader,
} from "@ce/db";
import type { WorkerBindings } from "../config/env.ts";
import { analyticsMetrics, type HandlerMetrics } from "../observability/metrics.ts";
import { handlers as registeredHandlers } from "./handlers/index.ts";
import type { HandlerRegistry } from "./registry.ts";
import { topicProducers, type TopicProducers } from "./queues.ts";

export interface EventRuntime {
  readonly db: Database;
  readonly outbox: OutboxReader;
  readonly health: HealthReader;
  /** Tasks of every workspace that are due (CR-185). */
  readonly tasks: TaskReader;
  readonly producers: TopicProducers;
  readonly handlers: HandlerRegistry;
  /** Where each handler run's metric point goes (AC-F006-3). */
  readonly metrics: HandlerMetrics;
  readonly now: () => number;
  readonly newId: IdFactory;
  /** Where log lines go; the console (Workers Logs) by default. */
  readonly logSink?: LogSink | undefined;
}

export type EventRuntimeOverrides = Partial<Omit<EventRuntime, "db" | "outbox" | "tasks">>;

export function createEventRuntime(
  env: WorkerBindings,
  overrides: EventRuntimeOverrides = {},
): EventRuntime {
  const now = overrides.now ?? Date.now;
  return Object.freeze({
    db: createDatabase(env.DB, { now, validateEvent }),
    outbox: createOutboxReader(env.DB),
    tasks: createTaskReader(env.DB),
    health: overrides.health ?? createHealthReader(env.DB),
    producers: overrides.producers ?? topicProducers(env),
    handlers: overrides.handlers ?? registeredHandlers,
    metrics: overrides.metrics ?? analyticsMetrics(env.METRICS),
    now,
    newId: overrides.newId ?? defaultNewId,
    logSink: overrides.logSink,
  });
}

/** A logger for one event chain or job, carrying its correlation id. */
export function loggerFor(
  runtime: Pick<EventRuntime, "logSink" | "now">,
  correlationId: string,
  fields: Record<string, unknown> = {},
): Logger {
  return createLogger({
    correlationId,
    fields,
    now: runtime.now,
    ...(runtime.logSink === undefined ? {} : { sink: runtime.logSink }),
  });
}
