/**
 * The event handler registry (docs/ARCHITECTURE.md, Event handlers): features
 * add `on("<event.type>", handler)` in `handlers/index.ts`. A handler runs for
 * every version of its type, so old versions stay handled (CL-EVENT-05).
 */
import { AppError } from "@ce/core/errors";
import type { EventEnvelope, EventInput } from "@ce/core/events";
import { getEvent } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import type { ScopedQuery, ScopedRepository } from "@ce/db";
import { EVENT_BUS_ERRORS } from "./errors.ts";

/** What a handler gets besides the event. It never commits: the runtime does. */
export interface HandlerContext {
  /** The event's workspace (or the instance, for instance-wide events). */
  readonly repository: ScopedRepository;
  /** Adds a state change to the batch the runtime commits with the processed mark. */
  add(query: ScopedQuery<unknown>): void;
  /** Adds a follow-up event, created with `followUp`, to the same batch. */
  emit(event: EventInput): void;
  /** A new event caused by the one being handled (same correlation id). */
  followUp: FollowUpFactory;
  readonly logger: Logger;
  readonly now: () => number;
}

export type FollowUpFactory = (
  type: string,
  input: { payload: Record<string, unknown>; subject?: string | null; version?: number },
) => EventInput;

export interface EventHandler {
  /** Stable name, recorded in processed_events and dead_letters. Dotted snake_case. */
  readonly name: string;
  handle(event: EventEnvelope, context: HandlerContext): Promise<void> | void;
  /**
   * The follow-up events for a permanent failure (AC-F005-3). A handler that
   * declares none has its permanent failures dead-lettered instead, so a
   * person sees them.
   */
  readonly onPermanentFailure?: (
    event: EventEnvelope,
    error: AppError,
    followUp: FollowUpFactory,
  ) => readonly EventInput[];
  /**
   * What the handler leaves behind once its retries ran out, such as giving
   * work back to a person (CR-220). It answers whether it did; false, or an
   * error, dead-letters the event as for any other handler.
   */
  readonly onExhausted?: (event: EventEnvelope, context: HandlerContext) => Promise<boolean>;
}

export interface HandlerRegistry {
  on(type: string, handler: EventHandler): HandlerRegistry;
  handlersFor(type: string): readonly EventHandler[];
  /** Every registered (type, handler name) pair. */
  list(): readonly { type: string; handler: string }[];
}

const HANDLER_NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;

function refuse(type: string, handler: string, reason: string): never {
  throw new AppError(EVENT_BUS_ERRORS.invalidHandler, { details: { type, handler, reason } });
}

export function createHandlerRegistry(): HandlerRegistry {
  const byType = new Map<string, EventHandler[]>();
  const registry: HandlerRegistry = {
    on(type, handler) {
      getEvent(type);
      if (!HANDLER_NAME.test(handler.name)) refuse(type, handler.name, "name is not snake_case");
      const list = byType.get(type) ?? [];
      if (list.some((each) => each.name === handler.name))
        refuse(type, handler.name, "already registered for this type");
      byType.set(type, [...list, handler]);
      return registry;
    },
    handlersFor: (type) => byType.get(type) ?? [],
    list: () =>
      [...byType].flatMap(([type, list]) => list.map((each) => ({ type, handler: each.name }))),
  };
  return registry;
}
