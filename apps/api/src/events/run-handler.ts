/**
 * Runs one handler for one event (F-005). The handler's changes, its
 * follow-up events and the `(event_id, handler)` mark in processed_events
 * commit in one batch, so a redelivered event is skipped (AC-F005-2).
 * Failures go by kind (AC-F005-3): retryable retries on RETRY_DELAYS_SECONDS,
 * permanent is acknowledged with the handler's follow-up events, poison (and
 * a retryable failure out of retries) is dead-lettered (AC-F005-4). Every run
 * writes a metric point with its outcome and duration (AC-F006-3).
 */
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import {
  causedBy,
  createEvent,
  getEvent,
  validateEvent,
  type EventEnvelope,
  type EventInput,
} from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { and, deadLetters, eq, isNull, processedEvents } from "@ce/db";
import type { HandlerRunOutcome } from "../observability/metrics.ts";
import { recordDeadLetter, scopeOf } from "./dead-letters.ts";
import { EVENT_BUS_ERRORS } from "./errors.ts";
import { commitAndDispatch } from "./publish.ts";
import type { EventHandler, FollowUpFactory, HandlerContext } from "./registry.ts";
import type { EventRuntime } from "./runtime.ts";

export type HandlerOutcome =
  | { readonly kind: "processed" | "skipped" | "followed_up" | "dead_lettered" }
  | { readonly kind: "retry"; readonly delaySeconds: number };

/** The wait before the next attempt after `attempts` tries; undefined once retries ran out. */
export function retryDelayAfter(attempts: number): number | undefined {
  return RETRY_DELAYS_SECONDS[Math.max(attempts, 1) - 1];
}

/**
 * The wait a provider asked for with `Retry-After` (an adapter's
 * `retryAfterSeconds` detail), at most the last retry delay; 0 when none.
 */
function requestedWait(error: AppError): number {
  const asked = error.details["retryAfterSeconds"];
  if (typeof asked !== "number" || !Number.isFinite(asked)) return 0;
  return Math.min(Math.max(asked, 0), Math.max(...RETRY_DELAYS_SECONDS));
}

/** True when the handler already processed the event, or gave up on it and it was not replayed. */
export async function alreadyHandled(
  runtime: EventRuntime,
  event: Pick<EventEnvelope, "id" | "workspaceId">,
  handler: string,
): Promise<boolean> {
  const repository = scopeOf(runtime, event.workspaceId);
  const [processed, dead] = await runtime.db.batch([
    repository.select(processedEvents, {
      where: and(eq(processedEvents.eventId, event.id), eq(processedEvents.handler, handler)),
      limit: 1,
    }),
    repository.select(deadLetters, {
      where: and(
        eq(deadLetters.eventId, event.id),
        eq(deadLetters.handler, handler),
        isNull(deadLetters.replayedAt),
      ),
      limit: 1,
    }),
  ]);
  return processed.length > 0 || dead.length > 0;
}

/** Follow-up events keep the correlation id and name the handled event as their cause (CL-EVENT-04). */
export function followUpFactory(runtime: EventRuntime, event: EventEnvelope): FollowUpFactory {
  return (type, input) =>
    createEvent(
      getEvent(type, input.version),
      { ...causedBy(event), subject: input.subject ?? null, actor: null, payload: input.payload },
      { newId: runtime.newId, now: runtime.now },
    );
}

/** Commits the handler's work (or its follow-ups) with the processed mark, then dispatches. */
async function commitHandled(
  runtime: EventRuntime,
  event: EventEnvelope,
  handler: EventHandler,
  logger: Logger,
  work: (context: HandlerContext) => Promise<void> | void,
): Promise<void> {
  const repository = scopeOf(runtime, event.workspaceId);
  const uow = repository.unitOfWork();
  const emitted: EventInput[] = [];
  await work({
    repository,
    add: (query) => void uow.add(query),
    emit: (input) => {
      validateEvent(input);
      emitted.push(input);
    },
    followUp: followUpFactory(runtime, event),
    logger,
    now: runtime.now,
  });
  uow.add(repository.insert(processedEvents, { eventId: event.id, handler: handler.name }));
  await commitAndDispatch(runtime, uow, emitted, logger);
}

/**
 * Lets the handler finish what its failed tries left open; false when it has
 * nothing to finish or could not, so the event is dead-lettered.
 */
export async function finishExhausted(
  runtime: EventRuntime,
  event: EventEnvelope,
  handler: EventHandler,
  logger: Logger,
): Promise<boolean> {
  const { onExhausted } = handler;
  if (onExhausted === undefined) return false;
  try {
    await commitHandled(runtime, event, handler, logger, async (context) => {
      if (!(await onExhausted(event, context))) throw new AppError(EVENT_BUS_ERRORS.notFinished);
    });
    logger.warn("event handler gave up after its retries", { handler: handler.name });
    return true;
  } catch (error) {
    const { code, kind } = toAppError(error);
    if (code !== EVENT_BUS_ERRORS.notFinished.code)
      logger.error("event handler could not finish after its retries", { code, kind });
    return false;
  }
}

async function onFailure(
  runtime: EventRuntime,
  event: EventEnvelope,
  handler: EventHandler,
  attempts: number,
  error: AppError,
  logger: Logger,
): Promise<HandlerOutcome> {
  if (error.kind === "retryable") {
    const scheduled = retryDelayAfter(attempts);
    if (scheduled !== undefined) {
      const delaySeconds = Math.max(scheduled, requestedWait(error));
      logger.info("event handler will retry", { code: error.code, attempts, delaySeconds });
      return { kind: "retry", delaySeconds };
    }
    if (await finishExhausted(runtime, event, handler, logger)) return { kind: "followed_up" };
  }
  if (error.kind === "permanent") {
    const followUps =
      handler.onPermanentFailure?.(event, error, followUpFactory(runtime, event)) ?? [];
    if (followUps.length > 0) {
      await commitHandled(runtime, event, handler, logger, (context) => {
        for (const followUp of followUps) context.emit(followUp);
      });
      logger.info("event handler failed permanently", { code: error.code, attempts });
      return { kind: "followed_up" };
    }
  }
  await recordDeadLetter(
    runtime,
    {
      eventId: event.id,
      workspaceId: event.workspaceId,
      eventType: event.type,
      event,
      handler: handler.name,
      error,
      attempts,
      correlationId: event.correlationId,
    },
    logger,
  );
  return { kind: "dead_lettered" };
}

async function runHandlerOnce(
  runtime: EventRuntime,
  event: EventEnvelope,
  handler: EventHandler,
  attempts: number,
  logger: Logger,
): Promise<HandlerOutcome> {
  if (await alreadyHandled(runtime, event, handler.name)) return { kind: "skipped" };
  try {
    await commitHandled(runtime, event, handler, logger, (context) =>
      handler.handle(event, context),
    );
    return { kind: "processed" };
  } catch (thrown) {
    const error = toAppError(thrown);
    // Another delivery of the same event committed first: nothing left to do.
    if (
      error.code === CORE_ERRORS.conflict.code &&
      (await alreadyHandled(runtime, event, handler.name))
    )
      return { kind: "skipped" };
    return onFailure(runtime, event, handler, attempts, error, logger);
  }
}

export async function runHandler(
  runtime: EventRuntime,
  event: EventEnvelope,
  handler: EventHandler,
  attempts: number,
  parentLogger: Logger,
): Promise<HandlerOutcome> {
  const logger = parentLogger.child({ handler: handler.name });
  const started = runtime.now();
  const point = (outcome: HandlerRunOutcome, errorCode?: string) => {
    const finished = runtime.now();
    runtime.metrics.handlerRun(
      {
        type: event.type,
        version: event.version,
        handler: handler.name,
        outcome,
        workspaceId: event.workspaceId,
        durationMs: finished - started,
        lagMs: started - event.occurredAt,
        attempts,
        errorCode,
      },
      logger,
    );
  };
  try {
    const outcome = await runHandlerOnce(runtime, event, handler, attempts, logger);
    point(outcome.kind);
    return outcome;
  } catch (thrown) {
    point("failed", toAppError(thrown).code);
    throw thrown;
  }
}
