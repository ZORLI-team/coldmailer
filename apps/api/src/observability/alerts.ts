/**
 * The alert check (AC-F006-4), run by cron every minute. It raises
 * `alert.raised` (an instance-wide event that the notification layer turns
 * into notifications, F-031) when:
 *
 * - dead letters stay unresolved (not replayed) past DLQ_ALERT_MINUTES. It
 *   raises once for each check in which at least one more dead letter crossed
 *   that age, so every new problem is announced once; `count` is every
 *   unresolved dead letter past the age and `minutes` the oldest one's age.
 * - a queue falls QUEUE_LAG_ALERT_MINUTES behind: events committed to the
 *   outbox but still not delivered to their topic queue. It raises once per
 *   topic when the oldest waiting event crosses that age (once per backlog,
 *   not every minute while it lasts); `count` is the waiting events of the
 *   topic and `minutes` the oldest one's age.
 *
 * "Crossed" means since the last such alert, which the outbox remembers, so
 * a check that ran late or not at all misses nothing (CR-223).
 *
 * The alert must not wait on the pipeline it watches (CR-139): after the
 * commit, the check runs the `alert.raised` handlers itself, at once. The
 * processed mark makes the queued copy a no-op; if the inline run fails, the
 * queued copy (or the sweeper) still delivers it.
 */
import { DLQ_ALERT_MINUTES, QUEUE_LAG_ALERT_MINUTES } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import {
  createEvent,
  EVENT_CATALOG,
  parseEvent,
  type EventEnvelope,
  type EventTopic,
} from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import { and, eq, gte, outboxEvents, type BacklogSummary } from "@ce/db";
import { groupBy, topicOf } from "../events/dispatcher.ts";
import { commitAndDispatch } from "../events/publish.ts";
import { runHandler } from "../events/run-handler.ts";
import type { EventRuntime } from "../events/runtime.ts";

/** The payload of `alert.raised` v1. */
export interface AlertPayload {
  alert: "dead_letters_unresolved" | "queue_lag";
  topic: EventTopic | null;
  count: number;
  minutes: number;
}

/** Whether an alert of this kind was raised since `time` grew as old as `ageMs`. */
async function told(
  runtime: EventRuntime,
  { alert, topic }: Pick<AlertPayload, "alert" | "topic">,
  time: number,
  ageMs: number,
): Promise<boolean> {
  const raised = await runtime.db.forInstance().select(outboxEvents, {
    where: and(
      eq(outboxEvents.type, EVENT_CATALOG.alertRaised.type),
      gte(outboxEvents.createdAt, time + ageMs),
    ),
  });
  return raised.some(({ payload }) => {
    const said = payload as Partial<AlertPayload> | null;
    return said?.alert === alert && said.topic === topic;
  });
}

function ageInMinutes(oldest: number | null, now: number): number {
  return oldest === null ? 0 : Math.max(Math.floor((now - oldest) / MS_PER_MINUTE), 0);
}

async function deadLetterAlert(runtime: EventRuntime, now: number): Promise<AlertPayload[]> {
  const ageMs = DLQ_ALERT_MINUTES * MS_PER_MINUTE;
  const summary = await runtime.health.unresolvedDeadLetters({ createdBefore: now - ageMs });
  const kind = { alert: "dead_letters_unresolved", topic: null } as const;
  const newest = summary.newestCreatedAt;
  if (newest === null || (await told(runtime, kind, newest, ageMs))) return [];
  return [
    {
      ...kind,
      count: summary.count,
      minutes: ageInMinutes(summary.oldestCreatedAt, now),
    },
  ];
}

function mergeSummaries(list: readonly BacklogSummary[]): BacklogSummary {
  const times = (pick: (each: BacklogSummary) => number | null) =>
    list.flatMap((each) => {
      const time = pick(each);
      return time === null ? [] : [time];
    });
  const oldest = times((each) => each.oldestCreatedAt);
  const newest = times((each) => each.newestCreatedAt);
  return {
    count: list.reduce((sum, each) => sum + each.count, 0),
    oldestCreatedAt: oldest.length > 0 ? Math.min(...oldest) : null,
    newestCreatedAt: newest.length > 0 ? Math.max(...newest) : null,
  };
}

async function queueLagAlerts(runtime: EventRuntime, now: number): Promise<AlertPayload[]> {
  const ageMs = QUEUE_LAG_ALERT_MINUTES * MS_PER_MINUTE;
  const unsent = await runtime.health.unsentOutbox({ createdBefore: now - ageMs });
  const alerts: AlertPayload[] = [];
  for (const [topic, list] of groupBy(unsent, topicOf)) {
    const summary = mergeSummaries(list);
    const kind = { alert: "queue_lag", topic } as const;
    const oldest = summary.oldestCreatedAt;
    if (oldest !== null && !(await told(runtime, kind, oldest, ageMs)))
      alerts.push({
        ...kind,
        count: summary.count,
        minutes: ageInMinutes(summary.oldestCreatedAt, now),
      });
  }
  return alerts;
}

/** Runs both checks and commits one `alert.raised` per alert; answers what it raised. */
export async function checkAlerts(runtime: EventRuntime, logger: Logger): Promise<AlertPayload[]> {
  const now = runtime.now();
  const alerts = [
    ...(await deadLetterAlert(runtime, now)),
    ...(await queueLagAlerts(runtime, now)),
  ];
  if (alerts.length === 0) return alerts;
  const events = alerts.map((payload) =>
    createEvent(
      EVENT_CATALOG.alertRaised,
      { workspaceId: null, correlationId: logger.correlationId, subject: null, payload },
      { newId: runtime.newId, now: runtime.now },
    ),
  );
  await commitAndDispatch(runtime, runtime.db.forInstance().unitOfWork(), events, logger);
  for (const payload of alerts) logger.warn("alert raised", { ...payload });
  await notifyNow(
    runtime,
    events.map((event) => parseEvent(event)),
    logger,
  );
  return alerts;
}

/** Runs the alert handlers on the committed events now, first attempt; a failure is left to the queue. */
async function notifyNow(
  runtime: EventRuntime,
  events: readonly EventEnvelope[],
  logger: Logger,
): Promise<void> {
  for (const event of events)
    for (const handler of runtime.handlers.handlersFor(event.type)) {
      try {
        await runHandler(runtime, event, handler, 1, logger);
      } catch (error) {
        const { code, kind } = toAppError(error);
        logger.warn("alert left for the queue", { handler: handler.name, code, kind });
      }
    }
}
