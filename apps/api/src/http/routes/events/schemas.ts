/**
 * The event explorer's request and answer schemas (F-006), and the mapping
 * from stored rows to answers. Times are ISO 8601 in UTC. Payloads hold ids
 * and small facts only (CL-EVENT-02), so they are returned as stored.
 */
import { z } from "@hono/zod-openapi";
import { EVENTS_PAGE_SIZE } from "@ce/core/constants";
import { EVENT_TYPE_PATTERN } from "@ce/core/events";
import type { deadLetters, outboxEvents, processedEvents, Row } from "@ce/db";

/** Ids and correlation ids as they appear in the outbox: letters, digits, `_` and `-`. */
const ID_TEXT = /^[A-Za-z0-9_-]{1,64}$/;

const time = z.iso.datetime().openapi({ example: "2026-11-15T09:30:00.000Z" });
const idText = z.string().regex(ID_TEXT);

export const pageQuerySchema = z.object({
  cursor: z.string().min(1).optional().openapi({ description: "From the previous page." }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(EVENTS_PAGE_SIZE)
    .default(EVENTS_PAGE_SIZE)
    .openapi({ description: "Rows per page, at most EVENTS_PAGE_SIZE." }),
});

export const eventQuerySchema = pageQuerySchema.extend({
  correlationId: idText.optional().openapi({ description: "Only this chain of events." }),
  subject: idText.optional().openapi({ description: "Only events about this id." }),
  type: z.string().regex(EVENT_TYPE_PATTERN).optional().openapi({ example: "message.received" }),
  since: z.iso
    .datetime({ offset: true })
    .optional()
    .openapi({ description: "Recorded at or after." }),
  until: z.iso.datetime({ offset: true }).optional().openapi({ description: "Recorded before." }),
});

export const deadLetterQuerySchema = pageQuerySchema.extend({
  status: z
    .enum(["unresolved", "replayed", "all"])
    .default("unresolved")
    .openapi({ description: "Unresolved dead letters have not been replayed." }),
});

export const eventRecordSchema = z
  .object({
    id: z.string().openapi({ example: "evt_01JC7Z8V5Q3W2E1R0T9Y8U7I6O" }),
    type: z.string(),
    version: z.number().int(),
    occurredAt: time,
    recordedAt: time,
    dispatchedAt: time.nullable(),
    workspaceId: z.string().nullable(),
    subject: z.string().nullable(),
    actor: z.string().nullable(),
    correlationId: z.string(),
    causationId: z.string().nullable(),
    payload: z.record(z.string(), z.unknown()),
  })
  .openapi("EventRecord");

export const deadLetterSchema = z
  .object({
    id: z.string().openapi({
      description: "`<event id>:<handler>`; replay with this id.",
      example: "evt_01JC7Z8V5Q3W2E1R0T9Y8U7I6O:inbox.thread_updater",
    }),
    eventId: z.string(),
    handler: z.string(),
    eventType: z.string().nullable(),
    errorCode: z.string(),
    errorMessage: z.string(),
    attempts: z.number().int(),
    firstFailedAt: time,
    lastFailedAt: time,
    replayedAt: time.nullable(),
    correlationId: z.string().nullable(),
    replayable: z.boolean(),
  })
  .openapi("DeadLetter");

export const handlerRunSchema = z
  .object({
    handler: z.string(),
    status: z.enum(["processed", "dead_lettered", "replayed"]),
    at: time,
    errorCode: z.string().nullable(),
    attempts: z.number().int().nullable(),
  })
  .openapi("HandlerRun");

export const eventPageSchema = z
  .object({ items: z.array(eventRecordSchema), nextCursor: z.string().nullable() })
  .openapi("EventPage");

export const eventDetailSchema = z
  .object({
    event: eventRecordSchema,
    handlers: z.array(handlerRunSchema),
    followUps: z.array(eventRecordSchema),
  })
  .openapi("EventDetail");

export const deadLetterPageSchema = z
  .object({ items: z.array(deadLetterSchema), nextCursor: z.string().nullable() })
  .openapi("DeadLetterPage");

export type EventRecord = z.infer<typeof eventRecordSchema>;
export type DeadLetterRecord = z.infer<typeof deadLetterSchema>;
export type HandlerRun = z.infer<typeof handlerRunSchema>;

const iso = (ms: number) => new Date(ms).toISOString();
const isoOrNull = (ms: number | null) => (ms === null ? null : iso(ms));

export function eventRecord(row: Row<typeof outboxEvents>): EventRecord {
  return {
    id: row.id,
    type: row.type,
    version: row.version,
    occurredAt: iso(row.occurredAt),
    recordedAt: iso(row.createdAt),
    dispatchedAt: isoOrNull(row.dispatchedAt),
    workspaceId: row.workspaceId,
    subject: row.subject,
    actor: row.actor,
    correlationId: row.correlationId,
    causationId: row.causationId,
    payload: row.payload as Record<string, unknown>,
  };
}

/** The separator of a dead letter's id: handler names never contain it. */
export const DEAD_LETTER_ID_SEPARATOR = ":";

export function deadLetterId(eventId: string, handler: string): string {
  return `${eventId}${DEAD_LETTER_ID_SEPARATOR}${handler}`;
}

function correlationOfMessage(message: unknown): string | null {
  const parsed = z.object({ correlationId: z.string().min(1) }).safeParse(message);
  return parsed.success ? parsed.data.correlationId : null;
}

export function deadLetterRecord(row: Row<typeof deadLetters>): DeadLetterRecord {
  return {
    id: deadLetterId(row.eventId, row.handler),
    eventId: row.eventId,
    handler: row.handler,
    eventType: row.eventType,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    attempts: row.attempts,
    firstFailedAt: iso(row.firstFailedAt),
    lastFailedAt: iso(row.lastFailedAt),
    replayedAt: isoOrNull(row.replayedAt),
    correlationId: correlationOfMessage(row.message),
    replayable: row.message !== null && row.replayedAt === null,
  };
}

/** What each handler did with an event, oldest first. */
export function handlerRuns(
  processed: readonly Row<typeof processedEvents>[],
  letters: readonly Row<typeof deadLetters>[],
): HandlerRun[] {
  const runs: (Omit<HandlerRun, "at"> & { time: number })[] = [
    ...processed.map((row) => ({
      handler: row.handler,
      status: "processed" as const,
      time: row.createdAt,
      errorCode: null,
      attempts: null,
    })),
    ...letters.map((row) => ({
      handler: row.handler,
      status: row.replayedAt === null ? ("dead_lettered" as const) : ("replayed" as const),
      time: row.replayedAt ?? row.lastFailedAt,
      errorCode: row.errorCode,
      attempts: row.attempts,
    })),
  ];
  return runs
    .sort((left, right) => left.time - right.time || left.handler.localeCompare(right.handler))
    .map(({ time: at, ...run }) => ({ ...run, at: iso(at) }));
}
