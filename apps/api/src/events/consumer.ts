/**
 * The queue consumer (F-005): routes each message by event type to the
 * registered handlers. Topic queues run the handlers; the dead-letter queue
 * records what Cloudflare gave up on. Every log line carries the event's
 * correlation id (AC-F006-1).
 */
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import { parseEvent, type EventEnvelope } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { recordDeadLetter } from "./dead-letters.ts";
import { EVENT_BUS_ERRORS } from "./errors.ts";
import { correlationOf, recordPoison } from "./poison.ts";
import { isDeadLetterQueue } from "./queues.ts";
import { alreadyHandled, finishExhausted, retryDelayAfter, runHandler } from "./run-handler.ts";
import type { EventRuntime } from "./runtime.ts";
import { loggerFor } from "./runtime.ts";

type Delivery = Message;

/** The longest wait, for a message whose own handling failed past the schedule. */
const LAST_DELAY_SECONDS = RETRY_DELAYS_SECONDS[RETRY_DELAYS_SECONDS.length - 1];

async function runHandlers(
  runtime: EventRuntime,
  event: EventEnvelope,
  message: Delivery,
  logger: Logger,
) {
  const outcomes = [];
  for (const handler of runtime.handlers.handlersFor(event.type))
    outcomes.push(await runHandler(runtime, event, handler, message.attempts, logger));
  const delays = outcomes.flatMap((outcome) =>
    outcome.kind === "retry" ? [outcome.delaySeconds] : [],
  );
  if (delays.length > 0) message.retry({ delaySeconds: Math.min(...delays) });
  else message.ack();
}

/** Records a dead letter for every handler that had not finished when retries ran out. */
async function recordExhausted(
  runtime: EventRuntime,
  event: EventEnvelope,
  message: Delivery,
  logger: Logger,
) {
  for (const handler of runtime.handlers.handlersFor(event.type)) {
    if (await alreadyHandled(runtime, event, handler.name)) continue;
    if (await finishExhausted(runtime, event, handler, logger)) continue;
    await recordDeadLetter(
      runtime,
      {
        eventId: event.id,
        workspaceId: event.workspaceId,
        eventType: event.type,
        event,
        handler: handler.name,
        error: new AppError(EVENT_BUS_ERRORS.retriesExhausted),
        attempts: RETRY_DELAYS_SECONDS.length + 1,
        correlationId: event.correlationId,
      },
      logger,
    );
  }
  message.ack();
}

async function consumeMessage(runtime: EventRuntime, message: Delivery, deadLetterQueue: boolean) {
  const correlationId = correlationOf(message.body) ?? runtime.newId("cor");
  const logger = loggerFor(runtime, correlationId, {
    messageId: message.id,
    attempts: message.attempts,
  });
  try {
    let event: EventEnvelope;
    try {
      event = parseEvent(message.body, { error: CORE_ERRORS.malformedMessage });
    } catch (error) {
      await recordPoison(runtime, message, error, correlationId, logger);
      message.ack();
      return;
    }
    const scoped = logger.child({ eventId: event.id, type: event.type });
    if (deadLetterQueue) await recordExhausted(runtime, event, message, scoped);
    else await runHandlers(runtime, event, message, scoped);
  } catch (thrown) {
    const { code, kind } = toAppError(thrown);
    logger.error("event message failed", { code, kind });
    message.retry({ delaySeconds: retryDelayAfter(message.attempts) ?? LAST_DELAY_SECONDS });
  }
}

/** The Worker's `queue()` entry: one batch from a topic queue or the dead-letter queue. */
export async function consumeBatch(runtime: EventRuntime, batch: MessageBatch): Promise<void> {
  const deadLetterQueue = isDeadLetterQueue(batch.queue);
  for (const message of batch.messages) await consumeMessage(runtime, message, deadLetterQueue);
}
