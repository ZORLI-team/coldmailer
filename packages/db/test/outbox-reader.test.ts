// T-009: the outbox sweeper's read across workspaces (AC-F005-1).
import { describe, expect, it } from "vitest";
import { createOutboxReader } from "../src/index.ts";

interface Recorded {
  sql: string;
  params: unknown[];
}

/** A D1 stand-in that records the one statement it runs and answers no rows. */
function recordingD1(): { d1: D1Database; statements: Recorded[] } {
  const statements: Recorded[] = [];
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...bound: unknown[]) => statement(sql, bound),
    raw: () => {
      statements.push({ sql, params });
      return Promise.resolve([]);
    },
    all: () => {
      statements.push({ sql, params });
      return Promise.resolve({ results: [], success: true, meta: {} });
    },
  });
  return { d1: { prepare: (sql: string) => statement(sql) } as unknown as D1Database, statements };
}

describe("createOutboxReader(env.DB)", () => {
  it("AC-F005-1 reads unsent rows of every workspace, oldest first, up to a limit", async () => {
    const { d1, statements } = recordingD1();
    const reader = createOutboxReader(d1);
    expect(Object.keys(reader)).toEqual(["unsent"]);
    expect(Object.isFrozen(reader)).toBe(true);

    expect(await reader.unsent({ createdBefore: 1_000, limit: 25 })).toEqual([]);
    expect(statements).toHaveLength(1);
    const [query] = statements;
    expect(query?.sql).toMatch(
      /from "outbox_events" where \("outbox_events"\."dispatched_at" is null and "outbox_events"\."created_at" <= \?\) order by "outbox_events"\."created_at" asc limit \?$/,
    );
    expect(query?.sql).not.toMatch(/workspace_id" =/);
    expect(query?.params).toEqual([1_000, 25]);
  });
});
