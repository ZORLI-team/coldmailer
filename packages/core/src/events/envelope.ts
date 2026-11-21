/**
 * The event envelope (docs/ARCHITECTURE.md, Events): the fields every event
 * carries around its payload. The payload is checked against the catalog
 * entry for `type` and `version` (`define.ts`); this schema checks the rest.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";

/** `noun.past_tense_verb` in snake_case, for example `message.received`. */
export const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

/** The topic queues of F-005; each event type is dispatched to one of them. */
export const EVENT_TOPICS = Object.freeze([
  "mail",
  "ai",
  "send",
  "research",
  "tracking",
  "delivery",
  "system",
] as const);

export type EventTopic = (typeof EVENT_TOPICS)[number];

/** Milliseconds since the epoch; an ISO time with an offset is read as one. */
const occurredAt = z.union([
  z.number().int().nonnegative(),
  z.iso.datetime({ offset: true }).transform((value) => Date.parse(value)),
]);

const optionalText = z
  .string()
  .min(1)
  .nullish()
  .transform((value) => value ?? null);

export const eventEnvelopeSchema = z.object({
  /** The event id; a replay keeps it, so handlers can tell they saw it. */
  id: idSchema("evt"),
  type: z.string().regex(EVENT_TYPE_PATTERN),
  version: z.number().int().positive(),
  occurredAt,
  /** Null only for instance-wide events. */
  workspaceId: idSchema("ws").nullable(),
  /** The id of the thing the event is about (a thread, a contact, a dead letter). */
  subject: optionalText,
  /** Who caused it: a user id, an app id, or null for the system. */
  actor: optionalText,
  /** Shared by every event, request and call that one entry point started. */
  correlationId: z.string().min(1),
  /** The id of the event (or request) that directly caused this one. */
  causationId: optionalText,
  /** Ids, not content: email bodies stay in R2. Checked by the catalog. */
  payload: z.record(z.string(), z.unknown()),
});

/** An event as written by a producer, before parsing. */
export type EventInput = z.input<typeof eventEnvelopeSchema>;

/** A parsed event: `Payload` is the catalog schema's output for its type and version. */
export type EventEnvelope<
  Type extends string = string,
  Payload extends Record<string, unknown> = Record<string, unknown>,
> = Omit<z.output<typeof eventEnvelopeSchema>, "type" | "payload"> & {
  readonly type: Type;
  readonly payload: Payload;
};
