// T-034: the expressions and subqueries features use instead of writing SQL
// (AC-F004-2): every subquery a scoped repository builds keeps its
// workspace filter (AC-F004-1).
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  createDatabase,
  eq,
  increment,
  inboxSearchDocuments,
  inboxThreads,
  inJsonList,
  matchesFullText,
  threadCounters,
} from "../src/index.ts";
import { stubD1 } from "./stub-d1.ts";

const NOW = Date.UTC(2026, 10, 16);
const WS = newId("ws");
const scoped = createDatabase(stubD1().d1, { now: () => NOW }).forWorkspace(WS);

describe("scoped expressions", () => {
  it("AC-F004-1 subqueries for updates and filters keep the workspace filter", () => {
    const thread = eq(inboxThreads.threadId, "thr_1");
    const update = scoped
      .update(
        inboxThreads,
        {
          subject: scoped.first(inboxThreads, inboxThreads.subject, {
            where: thread,
            orderBy: [inboxThreads.lastActivityAt],
          }),
          messageCount: scoped.count(inboxThreads, thread),
          participants: scoped.jsonArray(inboxThreads, inboxThreads.subject, thread),
        },
        scoped.exists(inboxThreads, thread),
      )
      .toSQL();
    expect(update.sql).toContain(
      '(select "subject" from "inbox_threads" where ("inbox_threads"."workspace_id" = ? and "inbox_threads"."thread_id" = ?) order by "inbox_threads"."last_activity_at" limit ?)',
    );
    expect(update.sql).toContain('(select count(*) from "inbox_threads" where (');
    expect(update.sql).toContain('(select json_group_array("inbox_threads"."subject")');
    expect(update.sql).toContain('exists (select 1 from "inbox_threads" where (');
    expect(update.params.filter((param) => param === WS)).toHaveLength(5);

    const filter = scoped
      .select(threadCounters, {
        where: eq(threadCounters.counter, scoped.values(inboxThreads, inboxThreads.intent, thread)),
      })
      .toSQL();
    expect(filter.sql).toContain('(select "intent" from "inbox_threads" where (');
    expect(filter.params).toEqual([WS, WS, "thr_1"]);
  });

  it("AC-F004-2 counters, long id lists and full-text matches need no SQL in features", () => {
    const counters = scoped
      .update(threadCounters, { count: increment(threadCounters.count, -1) })
      .toSQL();
    expect(counters.sql).toContain('"count" = "thread_counters"."count" + ?');
    expect(counters.params).toContain(-1);

    const ids = Array.from({ length: 150 }, (_, at) => `mbx_${at}`);
    const listed = scoped
      .select(inboxThreads, { where: inJsonList(inboxThreads.mailboxId, ids) })
      .toSQL();
    expect(listed.sql).toContain(
      '"inbox_threads"."mailbox_id" in (select value from json_each(?))',
    );
    expect(listed.params).toEqual([WS, JSON.stringify(ids)]);

    const found = scoped
      .select(inboxSearchDocuments, {
        where: matchesFullText(inboxSearchDocuments.seq, "inbox_search", '"priya"*'),
      })
      .toSQL();
    expect(found.sql).toContain(
      '"inbox_search_documents"."seq" in (select rowid from "inbox_search" where "inbox_search" match ?)',
    );
    expect(found.params).toEqual([WS, '"priya"*']);
  });

  it("AC-F004-1 an insert can skip rows a unique index already holds", () => {
    const row = { mailboxId: "mbx_1", counter: "all", count: 0 };
    expect(scoped.insert(threadCounters, row, { ignoreConflicts: true }).toSQL().sql).toMatch(
      /on conflict do nothing returning/,
    );
    expect(scoped.insert(threadCounters, row).toSQL().sql).not.toMatch(/on conflict/);
  });
});
