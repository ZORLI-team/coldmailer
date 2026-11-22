/**
 * The unit of work (AC-F004-3): state changes and the outbox rows of the
 * events they cause go to D1 in one batch, which commits together or not at all.
 */
import { AppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { outboxEvents } from "../schema/outbox-events.ts";
import { DB_ERRORS } from "./errors.ts";
import { outboxEventSchema, type OutboxEvent } from "./outbox-event.ts";
import type { ScopedQuery } from "./query.ts";
import type { ScopedRepository } from "./scoped-repository.ts";

export interface UnitOfWorkOptions {
  commit: (queries: readonly ScopedQuery<unknown>[]) => Promise<unknown[]>;
  /** Checks an event against the event catalog; throws to refuse it before commit. */
  validateEvent?: ((event: OutboxEvent) => void) | undefined;
}

export class UnitOfWork {
  readonly #repository: ScopedRepository;
  readonly #options: UnitOfWorkOptions;
  readonly #queries: ScopedQuery<unknown>[] = [];
  #committed = false;

  constructor(repository: ScopedRepository, options: UnitOfWorkOptions) {
    this.#repository = repository;
    this.#options = options;
  }

  /** How many statements the batch holds so far. */
  get size(): number {
    return this.#queries.length;
  }

  /** Adds a state change built by the same repository. */
  add(query: ScopedQuery<unknown>): this {
    this.#assertOpen();
    this.#queries.push(query);
    return this;
  }

  /** Adds an outbox row for `event` to the same batch as the state changes. */
  emit(event: OutboxEvent): this {
    this.#assertOpen();
    this.#options.validateEvent?.(event);
    const parsed = parseWith(outboxEventSchema, event, { source: "outbox event" });
    if (parsed.workspaceId !== this.#repository.workspaceId)
      throw new AppError(DB_ERRORS.scopeMismatch, {
        details: { eventId: parsed.id, type: parsed.type },
      });
    // The repository sets workspace_id from its own scope, which was just checked.
    this.#queries.push(this.#repository.insert(outboxEvents, parsed));
    return this;
  }

  /** Runs every statement as one D1 batch (one transaction). Commits once. */
  async commit(): Promise<unknown[]> {
    this.#assertOpen();
    this.#committed = true;
    if (this.#queries.length === 0) return [];
    return this.#options.commit(this.#queries);
  }

  #assertOpen(): void {
    if (this.#committed) throw new AppError(DB_ERRORS.alreadyCommitted);
  }
}
