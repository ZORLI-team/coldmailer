/**
 * The dispatcher (F-005): sends committed outbox events to their topic queue
 * and marks them sent. Delivery is at least once: an event whose send or mark
 * fails stays unsent and the sweeper sends it again (`src/cron/outbox-sweep.ts`).
 */
import { outboxEvents, type Database, type OutboxRow, inJsonList } from "@ce/db";
import { findEvent, type EventEnvelope, type EventTopic } from "@ce/core/events";
import { QUEUE_SEND_BATCH_MESSAGES, type TopicProducers } from "./queues.ts";

/** An event as it travels on a queue: the envelope, ids only. */
export type QueuedEvent = Pick<
  EventEnvelope,
  | "id"
  | "type"
  | "version"
  | "occurredAt"
  | "workspaceId"
  | "subject"
  | "actor"
  | "correlationId"
  | "causationId"
  | "payload"
>;

/** The envelope of an outbox row. */
export function eventFromRow(row: OutboxRow): QueuedEvent {
  return {
    id: row.id as QueuedEvent["id"],
    type: row.type,
    version: row.version,
    occurredAt: row.occurredAt,
    workspaceId: row.workspaceId as QueuedEvent["workspaceId"],
    subject: row.subject,
    actor: row.actor,
    correlationId: row.correlationId,
    causationId: row.causationId,
    payload: row.payload as QueuedEvent["payload"],
  };
}

/** The topic an event goes to; an unregistered type goes to `system`, where it is dead-lettered. */
export function topicOf(event: Pick<QueuedEvent, "type" | "version">): EventTopic {
  return findEvent(event.type, event.version)?.topic ?? "system";
}

/** Groups items by key, keeping their order (Map.groupBy is ES2024). */
export function groupBy<T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += size)
    out.push(items.slice(start, start + size));
  return out;
}

/** Sends each event to its topic queue. Throws if a queue refuses. */
export async function sendEvents(
  producers: TopicProducers,
  events: readonly QueuedEvent[],
): Promise<void> {
  const byTopic = groupBy(events, topicOf);
  for (const [topic, list] of byTopic)
    for (const chunk of chunks(list, QUEUE_SEND_BATCH_MESSAGES))
      await producers[topic].sendBatch(
        chunk.map((event) => ({ body: event, contentType: "json" as const })),
      );
}

/** Marks events sent, in one batch, through each event's own workspace scope. */
export async function markDispatched(
  db: Database,
  events: readonly QueuedEvent[],
  now: number,
): Promise<void> {
  const byScope = groupBy(events, (event) => event.workspaceId);
  const updates = [...byScope].map(([workspaceId, list]) =>
    (workspaceId === null ? db.forInstance() : db.forWorkspace(workspaceId)).update(
      outboxEvents,
      { dispatchedAt: now },
      inJsonList(
        outboxEvents.id,
        list.map((event) => event.id),
      ),
    ),
  );
  if (updates.length > 0) await db.batch(updates);
}

/** Sends events and marks them sent. Throws when either step fails; the rows stay unsent. */
export async function dispatchEvents(
  deps: { db: Database; producers: TopicProducers; now: () => number },
  events: readonly QueuedEvent[],
): Promise<void> {
  if (events.length === 0) return;
  await sendEvents(deps.producers, events);
  await markDispatched(deps.db, events, deps.now());
}
