/**
 * The event bus runtime (F-005): dispatcher, topic queues, consumer router,
 * handler registry, retries by kind, dead letters and replay. The Worker's
 * `queue()` entry is `handleQueue`.
 */
import type { WorkerBindings } from "../config/env.ts";
import { consumeBatch } from "./consumer.ts";
import { createEventRuntime, type EventRuntimeOverrides } from "./runtime.ts";

export { consumeBatch } from "./consumer.ts";
export { recordDeadLetter, replayDeadLetter, type ReplayInput } from "./dead-letters.ts";
export { dispatchEvents, eventFromRow, topicOf, type QueuedEvent } from "./dispatcher.ts";
export { EVENT_BUS_ERRORS } from "./errors.ts";
export { handlers } from "./handlers/index.ts";
export { commitAndDispatch, dispatchCommitted } from "./publish.ts";
export { ROUTER_HANDLER } from "./poison.ts";
export { TOPIC_QUEUES, topicProducers, type TopicProducers } from "./queues.ts";
export {
  createHandlerRegistry,
  type EventHandler,
  type HandlerContext,
  type HandlerRegistry,
} from "./registry.ts";
export { retryDelayAfter, type HandlerOutcome } from "./run-handler.ts";
export { createEventRuntime, loggerFor, type EventRuntime } from "./runtime.ts";

/** The Worker's `queue()` handler. */
export async function handleQueue(
  batch: MessageBatch,
  env: WorkerBindings,
  overrides: EventRuntimeOverrides = {},
): Promise<void> {
  await consumeBatch(createEventRuntime(env, overrides), batch);
}
