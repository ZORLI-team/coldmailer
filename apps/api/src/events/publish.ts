/**
 * Emit, commit, then dispatch (F-005): the events go into the outbox in the
 * same batch as the state change, and are sent to their topic queues right
 * after the commit. If the Worker stops or a send fails after the commit, the
 * rows stay unsent and the sweeper sends them (AC-F005-1).
 */
import { toAppError } from "@ce/core/errors";
import { parseEvent, type EventInput } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import type { UnitOfWork } from "@ce/db";
import { dispatchEvents, type QueuedEvent } from "./dispatcher.ts";
import type { EventRuntime } from "./runtime.ts";

/** Sends events committed a moment ago; a failure is logged and left to the sweeper. */
export async function dispatchCommitted(
  runtime: EventRuntime,
  events: readonly QueuedEvent[],
  logger: Logger,
): Promise<void> {
  try {
    await dispatchEvents(runtime, events);
  } catch (error) {
    const { code, kind } = toAppError(error);
    logger.warn("events left for the outbox sweeper", { code, kind, events: events.length });
  }
}

/** Adds `events` to `uow`, commits it, then dispatches them. */
export async function commitAndDispatch(
  runtime: EventRuntime,
  uow: UnitOfWork,
  events: readonly EventInput[],
  logger: Logger,
): Promise<QueuedEvent[]> {
  for (const event of events) uow.emit(event);
  await uow.commit();
  const committed = events.map((event) => parseEvent(event));
  await dispatchCommitted(runtime, committed, logger);
  return committed;
}
