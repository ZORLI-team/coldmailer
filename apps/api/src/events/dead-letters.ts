/**
 * Dead letters (AC-F005-4): a message a handler gave up on is stored in
 * `dead_letters` with the handler, error, attempts and times, and
 * `dead_letter.created` is emitted in the same batch. A replay sends the
 * original event again with its original id.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import {
  causedBy,
  createEvent,
  EVENT_CATALOG,
  EVENT_TYPE_PATTERN,
  parseEvent,
} from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { and, auditLog, deadLetters, eq, outboxEvents, type ScopedRepository } from "@ce/db";
import type { QueuedEvent } from "./dispatcher.ts";
import { EVENT_BUS_ERRORS } from "./errors.ts";
import { commitAndDispatch, dispatchCommitted } from "./publish.ts";
import type { EventRuntime } from "./runtime.ts";

export interface DeadLetterInput {
  eventId: Id<"evt">;
  workspaceId: Id<"ws"> | null;
  /** The type as read from the message, if it looked like one. */
  eventType: string | null;
  /** The parsed event, kept for replay; null when the message was unreadable. */
  event: QueuedEvent | null;
  handler: string;
  error: AppError;
  attempts: number;
  correlationId: string;
}

export function scopeOf(runtime: EventRuntime, workspaceId: Id<"ws"> | null): ScopedRepository {
  return workspaceId === null ? runtime.db.forInstance() : runtime.db.forWorkspace(workspaceId);
}

const letterOf = (eventId: string, handler: string) =>
  and(eq(deadLetters.eventId, eventId), eq(deadLetters.handler, handler));

/** Stores (or refreshes) the dead letter and emits `dead_letter.created` with it. */
export async function recordDeadLetter(
  runtime: EventRuntime,
  input: DeadLetterInput,
  logger: Logger,
): Promise<void> {
  const repository = scopeOf(runtime, input.workspaceId);
  const now = runtime.now();
  const where = letterOf(input.eventId, input.handler);
  const [existing] = await repository.select(deadLetters, { where, limit: 1 });
  const eventType =
    input.eventType !== null && EVENT_TYPE_PATTERN.test(input.eventType) ? input.eventType : null;
  const attempts = Math.max(input.attempts, 1);
  const failure = {
    eventType,
    errorCode: input.error.code,
    errorMessage: input.error.message,
    attempts,
    lastFailedAt: now,
    message: input.event,
    replayedAt: null,
  };
  const uow = repository.unitOfWork();
  uow.add(
    existing === undefined
      ? repository.insert(deadLetters, {
          ...failure,
          eventId: input.eventId,
          handler: input.handler,
          firstFailedAt: now,
        })
      : repository.update(deadLetters, failure, where),
  );
  const created = createEvent(
    EVENT_CATALOG.deadLetterCreated,
    {
      workspaceId: input.workspaceId,
      correlationId: input.correlationId,
      causationId: input.eventId,
      subject: input.eventId,
      payload: {
        eventId: input.eventId,
        eventType,
        handler: input.handler,
        errorCode: input.error.code,
        attempts,
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  await commitAndDispatch(runtime, uow, [created], logger);
  logger.warn("event dead-lettered", {
    eventId: input.eventId,
    handler: input.handler,
    code: input.error.code,
    kind: input.error.kind,
    attempts,
  });
}

export interface ReplayInput {
  workspaceId: Id<"ws"> | null;
  eventId: string;
  handler: string;
  /** The request (or job) that asked for the replay. */
  correlationId: string;
  actor?: string | null;
}

/**
 * Marks the dead letter replayed, emits `dead_letter.replayed`, and sends the
 * original event, with its original id, to its topic queue. Handlers that
 * already processed it skip it (processed_events); the failed one runs again.
 */
export async function replayDeadLetter(
  runtime: EventRuntime,
  input: ReplayInput,
  logger: Logger,
): Promise<QueuedEvent> {
  const repository = scopeOf(runtime, input.workspaceId);
  const where = letterOf(input.eventId, input.handler);
  const [letter] = await repository.select(deadLetters, { where, limit: 1 });
  if (letter === undefined)
    throw new AppError(CORE_ERRORS.notFound, { details: { resource: "dead_letter" } });
  let original: QueuedEvent;
  try {
    original = parseEvent(letter.message);
  } catch (error) {
    throw new AppError(EVENT_BUS_ERRORS.notReplayable, {
      details: { eventId: input.eventId },
      cause: error,
    });
  }
  const replayed = createEvent(
    EVENT_CATALOG.deadLetterReplayed,
    {
      ...causedBy(original),
      correlationId: input.correlationId,
      subject: original.id,
      actor: input.actor ?? null,
      payload: { eventId: original.id, handler: input.handler },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const uow = repository.unitOfWork();
  uow.add(repository.update(deadLetters, { replayedAt: runtime.now() }, where));
  // Unsent again with the mark, so the sweeper sends it if the send below fails (CR-223).
  uow.add(
    repository.update(outboxEvents, { dispatchedAt: null }, eq(outboxEvents.id, original.id)),
  );
  await commitAndDispatch(runtime, uow, [replayed], logger);
  await dispatchCommitted(runtime, [original], logger);
  return original;
}

export interface DismissInput {
  readonly workspaceId: Id<"ws">;
  readonly eventId: string;
  readonly handler: string;
  readonly correlationId: string;
  readonly actor: string | null;
}

/**
 * Drops a dead letter nobody will send again (CR-223), such as a message
 * that can no longer be read: it leaves the list and the alerts' count. The
 * audit log keeps what failed.
 */
export async function dismissDeadLetter(runtime: EventRuntime, input: DismissInput): Promise<void> {
  const repository = scopeOf(runtime, input.workspaceId);
  const where = letterOf(input.eventId, input.handler);
  const [letter] = await repository.select(deadLetters, { where, limit: 1 });
  if (letter === undefined)
    throw new AppError(CORE_ERRORS.notFound, { details: { resource: "dead_letter" } });
  const { eventType, errorCode, attempts } = letter;
  await runtime.db.batch([
    repository.delete(deadLetters, where),
    repository.insert(auditLog, {
      actor: input.actor ?? "system",
      action: "dead_letter.dismissed",
      subject: input.eventId,
      before: { handler: input.handler, eventType, errorCode, attempts },
      after: null,
      correlationId: input.correlationId,
    }),
  ]);
}
