/**
 * The event explorer's request and answer schemas (F-006), and the mapping
 * from stored rows to answers. Times are ISO 8601 in UTC. Payloads hold ids
 * and small facts only (CL-EVENT-02), so they are returned as stored.
 */
import { z } from "@hono/zod-openapi";
import { deadLetters, outboxEvents, type processedEvents, type Row } from "@ce/db";
import { itemFields, listAnswer, listQuery } from "../../lists/index.ts";
import { DEAD_LETTER_ID_SEPARATOR, DEAD_LETTERS, EVENTS } from "./lists.ts";

const time = z.iso.datetime().openapi({ example: "2026-11-15T09:30:00.000Z" });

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

export const eventPageSchema = listAnswer("EventPage", eventRecordSchema, z.string());

export const EVENT_FIELDS = itemFields(eventRecordSchema, {
  table: outboxEvents,
  needs: ["occurredAt", "createdAt", "dispatchedAt"],
  columns: { recordedAt: ["createdAt"] },
});
export const eventQuerySchema = z.object(listQuery(EVENTS, EVENT_FIELDS));

export const eventDetailSchema = z
  .object({
    event: eventRecordSchema,
    handlers: z.array(handlerRunSchema),
    followUps: z.array(eventRecordSchema),
  })
  .openapi("EventDetail");

export const deadLetterPageSchema = listAnswer("DeadLetterPage", deadLetterSchema, z.string());

export const DEAD_LETTER_FIELDS = itemFields(deadLetterSchema, {
  table: deadLetters,
  needs: ["firstFailedAt", "lastFailedAt", "replayedAt"],
  columns: {
    id: ["eventId", "handler"],
    correlationId: ["message"],
    replayable: ["message", "replayedAt"],
  },
});
export const deadLetterQuerySchema = z.object(listQuery(DEAD_LETTERS, DEAD_LETTER_FIELDS));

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
