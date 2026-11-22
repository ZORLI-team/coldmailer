/**
 * The outbox sweeper's one read across workspaces (F-005, T-009): outbox rows
 * still unsent, oldest first, whatever their workspace. It is read-only and
 * limited to `outbox_events`; marking rows sent goes through the scoped
 * repository of each row's workspace. It uses the `outbox_events_unsent`
 * partial index.
 */
import { and, asc, isNull, lte, type InferSelectModel } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { outboxEvents } from "../schema/outbox-events.ts";

export type OutboxRow = InferSelectModel<typeof outboxEvents>;

export interface UnsentOutboxQuery {
  /** Only rows created at or before this time (epoch milliseconds). */
  createdBefore: number;
  /** At most this many rows. */
  limit: number;
}

export interface OutboxReader {
  /** Unsent outbox rows of every workspace and the instance, oldest first. */
  unsent(query: UnsentOutboxQuery): Promise<OutboxRow[]>;
}

export function createOutboxReader(d1: D1Database): OutboxReader {
  const db = drizzle(d1);
  return Object.freeze({
    unsent: ({ createdBefore, limit }: UnsentOutboxQuery) =>
      db
        .select()
        .from(outboxEvents)
        .where(and(isNull(outboxEvents.dispatchedAt), lte(outboxEvents.createdAt, createdBefore)))
        .orderBy(asc(outboxEvents.createdAt))
        .limit(limit),
  });
}
