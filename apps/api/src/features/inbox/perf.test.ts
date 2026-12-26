// T-034: the thread list on a seeded dataset (CL-PERF-02: p95 under
// INBOX_LIST_P95_MS) and the plans of the inbox's hot queries (CL-DATA-03).
import { INBOX_LIST_P95_MS, INBOX_PAGE_SIZE } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import {
  eq,
  inboxSearchDocuments,
  inboxThreads,
  matchesFullText,
  messages,
  threadCounters,
} from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { filterCondition } from "./counters.ts";
import { database, mailboxOf, T0, team } from "./fixtures/inbox.ts";
import { THREADS as INBOX_THREADS, threadPageQuery } from "./list.ts";
import { SEARCH_INDEX } from "./search.ts";
import { listRead } from "../../http/lists/index.ts";

const api = useWebhooksApi();

const MAILBOXES = 8;
const THREADS = 2400;
const ROWS_PER_INSERT = 5;
const RUNS = 30;
const P95 = 0.95;

async function plan(query: { toSQL(): { sql: string; params: unknown[] } }) {
  const { sql, params } = query.toSQL();
  const { results } = await env.DB.prepare(`explain query plan ${sql}`)
    .bind(...params)
    .all<{ detail: string }>();
  return results.map((row) => row.detail).join("\n");
}

function row(mailboxId: Id<"mbx">, at: number) {
  return {
    threadId: newId("thr"),
    mailboxId,
    subject: `Thread ${at}`,
    participants: [`p${at}@example.co`],
    contactId: null,
    companyId: null,
    lastActivityAt: T0 + at,
    lastInboundAt: at % 2 === 0 ? T0 + at : null,
    lastDirection: at % 2 === 0 ? ("inbound" as const) : ("outbound" as const),
    latestMessageId: null,
    messageCount: 2,
    intent: at % 3 === 0 ? "interested" : null,
    triageStatus: null,
    needsReply: at % 2 === 0,
  };
}

describe("the thread list on seeded data", () => {
  it(`CL-PERF-02 AC-F028-1 answers a page under INBOX_LIST_P95_MS at p95 over ${THREADS} threads`, async () => {
    const t = await team(api);
    const boxes: { id: Id<"mbx">; address: string }[] = [];
    for (let at = 0; at < MAILBOXES; at += 1)
      boxes.push(await mailboxOf(t.workspaceId, at % 2 === 0 ? t.member : t.colleague, "shared"));
    const db = database();
    const repository = db.forWorkspace(t.workspaceId);
    const rows = Array.from({ length: THREADS }, (_, at) =>
      row(boxes[at % MAILBOXES]?.id ?? newId("mbx"), at),
    );
    const statements = [];
    for (let at = 0; at < rows.length; at += ROWS_PER_INSERT)
      statements.push(repository.insert(inboxThreads, rows.slice(at, at + ROWS_PER_INSERT)));
    await db.batch(statements);

    const timings: number[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      const path = run % 2 === 0 ? "/v1/threads" : "/v1/threads?filter=needs_reply";
      const started = performance.now();
      const response = await t.as(t.member, path);
      timings.push(performance.now() - started);
      expect(response.status).toBe(200);
      expect((await response.json<{ items: unknown[] }>()).items).toHaveLength(INBOX_PAGE_SIZE);
    }
    timings.sort((left, right) => left - right);
    const p95 = timings[Math.ceil(timings.length * P95) - 1] ?? Infinity;
    expect(p95).toBeLessThan(INBOX_LIST_P95_MS);
  });

  it("CL-DATA-03 the list, counts, thread and search queries read through indexes starting with workspace_id", async () => {
    const ws = newId("ws");
    const db = database();
    const mailboxes = [
      { id: newId("mbx"), access: "full" as const, ownerId: null, scope: "shared" as const },
    ];
    const page = (filter: Parameters<typeof filterCondition>[0]) =>
      threadPageQuery(db, ws, {
        mailboxes,
        filter,
        read: listRead(INBOX_THREADS, { limit: 50, before: `${T0}:${newId("thr")}` }),
      });
    expect(await plan(page("all"))).toMatch(
      /USING INDEX inbox_threads_workspace_(mailbox_)?activity/,
    );
    expect(await plan(page("needs_reply"))).toMatch(
      /USING INDEX inbox_threads_workspace_(mailbox_)?activity/,
    );
    const repository = db.forWorkspace(ws);
    expect(
      await plan(
        repository.select(threadCounters, {
          where: eq(threadCounters.mailboxId, mailboxes[0]?.id ?? ""),
        }),
      ),
    ).toMatch(/USING (COVERING )?INDEX thread_counters_workspace_mailbox_counter/);
    expect(
      await plan(repository.select(messages, { where: eq(messages.threadId, newId("thr")) })),
    ).toMatch(/USING INDEX messages_workspace_thread/);
    const search = repository.select(inboxSearchDocuments, {
      where: matchesFullText(inboxSearchDocuments.seq, SEARCH_INDEX, '"pricing"*'),
    });
    expect(await plan(search)).toMatch(/VIRTUAL TABLE INDEX/);
  });
});
