// T-034: the demo workspace's inbox index: one row per demo thread with its
// label and whether it waits for a reply, the counters the inbox's filters
// show, and every message findable by search (the text kept in the index
// only), rewritten (never doubled) when the seed runs again.
import {
  createDatabase,
  inboxSearchDocuments,
  inboxThreads,
  matchesFullText,
  threadCounters,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 15);
const now = () => NOW;

describe("demo inbox", () => {
  it("T-034 indexes each demo thread for the inbox list, its counters and search, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const rows = await workspace.select(inboxThreads);
    expect(rows).toHaveLength(result.data.threads.length);
    for (const thread of result.data.threads)
      expect(rows.find((row) => row.threadId === thread.id)).toMatchObject({
        subject: thread.subject,
        intent: thread.intent,
        triageStatus: "completed",
        messageCount: thread.messages.length,
        lastDirection: "inbound",
        needsReply: thread.intent !== "out_of_office",
      });
    const counters = Object.fromEntries(
      (await workspace.select(threadCounters)).map((row) => [row.counter, row.count]),
    );
    expect(counters).toMatchObject({
      all: result.data.threads.length,
      needs_reply: result.data.threads.length - 1,
      needs_review: 0,
      out_of_office: 1,
    });
    const documents = await workspace.select(inboxSearchDocuments);
    expect(documents).toHaveLength(result.data.threads.flatMap((thread) => thread.messages).length);
    expect(documents.every((document) => document.body === "")).toBe(true);
    const found = await workspace.select(inboxSearchDocuments, {
      where: matchesFullText(inboxSearchDocuments.seq, "inbox_search", '"quickbooks"*'),
    });
    expect(found.length).toBeGreaterThan(0);
  });
});
