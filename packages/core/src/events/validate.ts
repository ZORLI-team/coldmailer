/**
 * Reading and writing events against the catalog (AC-F005-5). Producers use
 * `createEvent`; `validateEvent` is the hook `createDatabase({ validateEvent })`
 * runs in `uow.emit()`, so an unregistered type or a bad payload throws before
 * commit. Queue consumers call `parseEvent(body, { error: CORE_ERRORS.malformedMessage })`
 * so an unreadable message is poison.
 */
import type { z } from "zod";
import { AppError } from "../errors/app-error.ts";
import type { ErrorCode } from "../errors/types.ts";
import { newId as defaultNewId, type Id, type IdFactory } from "../ids/index.ts";
import { describeIssues } from "../validation/index.ts";
import { getEvent, isRegistered, type EventDefinition, type PayloadSchema } from "./define.ts";
import { eventEnvelopeSchema, type EventEnvelope } from "./envelope.ts";
import { EVENT_ERRORS } from "./errors.ts";

export interface ParseEventOptions {
  /** One code for every failure, such as poison `event.malformed_message` in a consumer. */
  error?: ErrorCode;
}

/** A parsed event of a known definition. */
export type EventOf<Definition extends EventDefinition> = EventEnvelope<
  Definition["type"],
  z.output<Definition["schema"]>
> & { readonly version: Definition["version"] };

function fail(
  code: ErrorCode,
  options: ParseEventOptions,
  details: Record<string, string | number | readonly string[]>,
  cause?: unknown,
): never {
  throw new AppError(options.error ?? code, { details, cause });
}

/** Parses the envelope, finds its catalog entry and parses the payload with it. */
export function parseEvent(input: unknown, options: ParseEventOptions = {}): EventEnvelope {
  const envelope = eventEnvelopeSchema.safeParse(input);
  if (!envelope.success)
    fail(
      EVENT_ERRORS.invalidEnvelope,
      options,
      { issues: describeIssues(envelope.error) },
      envelope.error,
    );
  const { type, version } = envelope.data;
  let definition: EventDefinition;
  try {
    definition = getEvent(type, version);
  } catch (error) {
    fail(EVENT_ERRORS.unregisteredType, options, { type, version }, error);
  }
  const payload = definition.schema.safeParse(envelope.data.payload);
  if (!payload.success)
    fail(
      EVENT_ERRORS.invalidPayload,
      options,
      { type, version, issues: describeIssues(payload.error) },
      payload.error,
    );
  return Object.freeze({ ...envelope.data, payload: payload.data });
}

/** The `uow.emit()` hook: throws when `input` is not a registered, valid event. */
export function validateEvent(input: unknown): void {
  parseEvent(input);
}

export interface CreateEventInput<Schema extends PayloadSchema> {
  workspaceId: Id<"ws"> | null;
  correlationId: string;
  causationId?: string | null;
  subject?: string | null;
  actor?: string | null;
  payload: z.input<Schema>;
}

export interface CreateEventOptions {
  newId?: IdFactory;
  now?: () => number;
}

/** A new, valid event of `definition`, with a fresh `evt_` id and the time now. */
export function createEvent<Definition extends EventDefinition>(
  definition: Definition,
  input: CreateEventInput<Definition["schema"]>,
  options: CreateEventOptions = {},
): EventOf<Definition> {
  if (!isRegistered(definition))
    throw new AppError(EVENT_ERRORS.unregisteredType, {
      details: { type: definition.type, version: definition.version },
    });
  const event = parseEvent({
    ...input,
    id: (options.newId ?? defaultNewId)("evt"),
    type: definition.type,
    version: definition.version,
    occurredAt: (options.now ?? Date.now)(),
  });
  return event as EventOf<Definition>;
}

/** The ids a follow-up event takes from the event that caused it (CL-EVENT-04). */
export function causedBy(event: Pick<EventEnvelope, "id" | "workspaceId" | "correlationId">): {
  workspaceId: Id<"ws"> | null;
  correlationId: string;
  causationId: Id<"evt">;
} {
  return {
    workspaceId: event.workspaceId,
    correlationId: event.correlationId,
    causationId: event.id,
  };
}
