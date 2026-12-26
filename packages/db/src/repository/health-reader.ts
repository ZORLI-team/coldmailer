/**
 * The alert check's reads across workspaces (F-006, T-010): how many dead
 * letters are unresolved and how old, and how many outbox rows are still
 * unsent, by event type. Read-only aggregates over `dead_letters` and
 * `outbox_events`, using their partial indexes on unreplayed and unsent rows.
 * Like the outbox reader (CR-019), it is the one place these reads span
 * workspaces; nothing here returns a row's content.
 */
import { and, count, isNull, lte, max, min } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { deadLetters } from "../schema/dead-letters.ts";
import { outboxEvents } from "../schema/outbox-events.ts";

export interface HealthQuery {
  /** Only rows created at or before this time (epoch milliseconds). */
  createdBefore: number;
}

/** How many rows match, and when the oldest and newest of them were created. */
export interface BacklogSummary {
  count: number;
  oldestCreatedAt: number | null;
  newestCreatedAt: number | null;
}

export interface UnsentSummary extends BacklogSummary {
  type: string;
  version: number;
}

export interface HealthReader {
  /** Dead letters of every workspace and the instance not yet replayed, by when each last failed (CR-223). */
  unresolvedDeadLetters(query: HealthQuery): Promise<BacklogSummary>;
  /** Outbox rows of every workspace and the instance not yet sent, by event type and version. */
  unsentOutbox(query: HealthQuery): Promise<UnsentSummary[]>;
}

export function createHealthReader(d1: D1Database): HealthReader {
  const db = drizzle(d1);
  return Object.freeze({
    unresolvedDeadLetters: async ({ createdBefore }: HealthQuery) => {
      const [row] = await db
        .select({
          count: count(),
          oldestCreatedAt: min(deadLetters.lastFailedAt),
          newestCreatedAt: max(deadLetters.lastFailedAt),
        })
        .from(deadLetters)
        .where(and(isNull(deadLetters.replayedAt), lte(deadLetters.lastFailedAt, createdBefore)));
      return {
        count: row?.count ?? 0,
        oldestCreatedAt: row?.oldestCreatedAt ?? null,
        newestCreatedAt: row?.newestCreatedAt ?? null,
      };
    },
    unsentOutbox: ({ createdBefore }: HealthQuery) =>
      db
        .select({
          type: outboxEvents.type,
          version: outboxEvents.version,
          count: count(),
          oldestCreatedAt: min(outboxEvents.createdAt),
          newestCreatedAt: max(outboxEvents.createdAt),
        })
        .from(outboxEvents)
        .where(and(isNull(outboxEvents.dispatchedAt), lte(outboxEvents.createdAt, createdBefore)))
        .groupBy(outboxEvents.type, outboxEvents.version),
  });
}
