/** What the event explorer's two lists offer (F-006): their orders, filters and older `before`. */
import { EVENTS_PAGE_SIZE } from "@ce/core/constants";
import { EVENT_TYPE_PATTERN } from "@ce/core/events";
import { deadLetters, eventArchives, gte, isNotNull, isNull, lt, outboxEvents } from "@ce/db";
import { z } from "@hono/zod-openapi";
import { afterText, defineList, equals, type ListFilter } from "../../lists/index.ts";
import { decodeCursor, encodeCursor } from "./cursor.ts";

/** Ids and correlation ids as they appear in the outbox: letters, digits, `_` and `-`. */
const ID_TEXT = /^[A-Za-z0-9_-]{1,64}$/;
/** The separator of a dead letter's id: handler names never contain it. */
export const DEAD_LETTER_ID_SEPARATOR = ":";

const idText = (description: string) =>
  z.string().regex(ID_TEXT).optional().openapi({ description });
const isoTime = (description: string) =>
  z.iso.datetime({ offset: true }).optional().openapi({ description });

export const EVENTS = defineList({
  sorts: {
    recordedAt: [
      { field: "createdAt", column: outboxEvents.createdAt },
      { field: "id", column: outboxEvents.id },
    ],
  },
  defaultSort: "-recordedAt",
  filters: {
    correlationId: equals(outboxEvents.correlationId, idText("Only this chain of events.")),
    subject: equals(outboxEvents.subject, idText("Only events about this id.")),
    type: equals(
      outboxEvents.type,
      z.string().regex(EVENT_TYPE_PATTERN).optional().openapi({ example: "message.received" }),
    ),
    since: {
      schema: isoTime("Recorded at or after."),
      where: (value: string) => gte(outboxEvents.createdAt, Date.parse(value)),
    },
    until: {
      schema: isoTime("Recorded before."),
      where: (value: string) => lt(outboxEvents.createdAt, Date.parse(value)),
    },
  },
  pageSize: EVENTS_PAGE_SIZE,
  pageSizeMax: EVENTS_PAGE_SIZE,
  legacy: afterText(
    "before",
    z.string().min(1),
    (value) => {
      const { createdAt, key } = decodeCursor(value);
      return [createdAt, key];
    },
    ([createdAt, id]) => encodeCursor({ createdAt: Number(createdAt), key: String(id) }),
  ),
});

/** Files of older events (CR-231): those that hold any event of the time asked for. */
export const EVENT_ARCHIVES = defineList({
  sorts: {
    until: [
      { field: "lastAt", column: eventArchives.lastAt },
      { field: "id", column: eventArchives.id },
    ],
  },
  defaultSort: "-until",
  filters: {
    since: {
      schema: isoTime("With events recorded at or after."),
      where: (value: string) => gte(eventArchives.lastAt, Date.parse(value)),
    },
    until: {
      schema: isoTime("With events recorded before."),
      where: (value: string) => lt(eventArchives.firstAt, Date.parse(value)),
    },
  },
  pageSize: EVENTS_PAGE_SIZE,
  pageSizeMax: EVENTS_PAGE_SIZE,
});

const STATUSES = ["unresolved", "replayed", "all"] as const;
const status: ListFilter<(typeof STATUSES)[number]> = {
  schema: z
    .enum(STATUSES)
    .default("unresolved")
    .openapi({ description: "Unresolved dead letters have not been replayed." }),
  where: (value) =>
    value === "all"
      ? undefined
      : value === "replayed"
        ? isNotNull(deadLetters.replayedAt)
        : isNull(deadLetters.replayedAt),
};

export const DEAD_LETTERS = defineList({
  sorts: {
    recordedAt: [
      { field: "createdAt", column: deadLetters.createdAt },
      { field: "eventId", column: deadLetters.eventId },
      { field: "handler", column: deadLetters.handler },
    ],
  },
  defaultSort: "-recordedAt",
  filters: { status },
  pageSize: EVENTS_PAGE_SIZE,
  pageSizeMax: EVENTS_PAGE_SIZE,
  legacy: afterText(
    "before",
    z.string().min(1),
    (value) => {
      const { createdAt, key } = decodeCursor(value);
      const split = key.indexOf(DEAD_LETTER_ID_SEPARATOR);
      return [createdAt, key.slice(0, split), key.slice(split + 1)];
    },
    ([createdAt, ...key]) =>
      encodeCursor({ createdAt: Number(createdAt), key: key.join(DEAD_LETTER_ID_SEPARATOR) }),
  ),
});
