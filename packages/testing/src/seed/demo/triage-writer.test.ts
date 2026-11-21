// T-033: the demo workspace's triage labels: each demo thread's reply with
// its intent, confidence, summary and the intent table's actions, rewritten
// (never doubled) when the seed runs again.
import { createDatabase, triageResults } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 15);
const now = () => NOW;

describe("demo triage", () => {
  it("T-033 labels each demo reply with its intent, summary and actions, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const rows = await db.forWorkspace(result.workspaceId).select(triageResults);
    expect(rows).toHaveLength(result.data.threads.length);
    const byThread = new Map(rows.map((row) => [row.threadId, row]));
    for (const thread of result.data.threads) {
      const reply = thread.messages.filter((message) => message.direction === "inbound").at(-1);
      expect(byThread.get(thread.id)).toMatchObject({
        messageId: reply?.id,
        status: "completed",
        intent: thread.intent,
        confidence: thread.confidence,
        source: "model",
        summary: thread.summary,
      });
    }
    expect(rows.find((row) => row.intent === "referral")?.actions).toEqual([
      "stop_contact",
      "create_referral",
    ]);
  });
});
