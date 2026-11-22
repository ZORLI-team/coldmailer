/**
 * The mailboxes using each provider app, for its health (AC-F017-4). The
 * mailbox feature (T-023) records which app each mailbox signed in with and
 * adds its counter here with `providerAppMailboxes.define(...)`; until then
 * no mailbox uses any app.
 */
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";

export interface MailboxCounter {
  /** Stable name, such as `mailboxes`. */
  readonly name: string;
  /**
   * The mailboxes connected through the app: in `workspaceId` only, or in
   * every workspace when it is null (the instance admin's view).
   */
  count(db: Database, providerAppId: Id<"app">, workspaceId: Id<"ws"> | null): Promise<number>;
}

export interface MailboxCounters {
  /** Adds a counter; answers a function that removes it again. */
  define(counter: MailboxCounter): () => void;
  /** The sum of every counter; 0 when there is none. */
  count(db: Database, providerAppId: Id<"app">, workspaceId: Id<"ws"> | null): Promise<number>;
}

export function createMailboxCounters(): MailboxCounters {
  const counters = new Map<string, MailboxCounter>();
  return Object.freeze({
    define(counter: MailboxCounter) {
      counters.set(counter.name, counter);
      return () => {
        if (counters.get(counter.name) === counter) counters.delete(counter.name);
      };
    },
    async count(db: Database, providerAppId: Id<"app">, workspaceId: Id<"ws"> | null) {
      let total = 0;
      for (const counter of counters.values())
        total += await counter.count(db, providerAppId, workspaceId);
      return total;
    },
  });
}

/** The counters a provider app's health adds up. The mailbox feature adds its own. */
export const providerAppMailboxes = createMailboxCounters();
