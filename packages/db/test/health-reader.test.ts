// T-010: the alert check's reads across workspaces (AC-F006-4).
import { describe, expect, it } from "vitest";
import { createHealthReader } from "../src/index.ts";

interface Recorded {
  sql: string;
  params: unknown[];
}

/** A D1 stand-in that records each statement it runs and answers `rows`. */
function recordingD1(rows: unknown[][]): { d1: D1Database; statements: Recorded[] } {
  const statements: Recorded[] = [];
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...bound: unknown[]) => statement(sql, bound),
    raw: () => {
      statements.push({ sql, params });
      return Promise.resolve(rows);
    },
    all: () => {
      statements.push({ sql, params });
      return Promise.resolve({ results: rows, success: true, meta: {} });
    },
  });
  return { d1: { prepare: (sql: string) => statement(sql) } as unknown as D1Database, statements };
}

describe("createHealthReader(env.DB)", () => {
  it("AC-F006-4 summarises unreplayed dead letters of every workspace up to a time", async () => {
    const { d1, statements } = recordingD1([[2, 1_000, 1_500]]);
    const reader = createHealthReader(d1);
    expect(Object.keys(reader)).toEqual(["unresolvedDeadLetters", "unsentOutbox"]);
    expect(Object.isFrozen(reader)).toBe(true);

    expect(await reader.unresolvedDeadLetters({ createdBefore: 2_000 })).toEqual({
      count: 2,
      oldestCreatedAt: 1_000,
      newestCreatedAt: 1_500,
    });
    const [query] = statements;
    expect(query?.sql).toMatch(
      /from "dead_letters" where \("dead_letters"\."replayed_at" is null and "dead_letters"\."last_failed_at" <= \?\)$/,
    );
    expect(query?.sql).not.toMatch(/workspace_id/);
    expect(query?.params).toEqual([2_000]);
  });

  it("AC-F006-4 answers zero and no times when nothing is unresolved", async () => {
    const { d1 } = recordingD1([]);
    expect(await createHealthReader(d1).unresolvedDeadLetters({ createdBefore: 1 })).toEqual({
      count: 0,
      oldestCreatedAt: null,
      newestCreatedAt: null,
    });
  });

  it("AC-F006-4 summarises unsent outbox rows of every workspace by type and version", async () => {
    const { d1, statements } = recordingD1([["test_order.placed", 1, 3, 100, 300]]);
    const unsent = await createHealthReader(d1).unsentOutbox({ createdBefore: 400 });
    expect(unsent).toEqual([
      {
        type: "test_order.placed",
        version: 1,
        count: 3,
        oldestCreatedAt: 100,
        newestCreatedAt: 300,
      },
    ]);
    const [query] = statements;
    expect(query?.sql).toMatch(
      /from "outbox_events" where \("outbox_events"\."dispatched_at" is null and "outbox_events"\."created_at" <= \?\) group by "outbox_events"\."type", "outbox_events"\."version"$/,
    );
    expect(query?.sql).not.toMatch(/workspace_id/);
    expect(query?.params).toEqual([400]);
  });
});
