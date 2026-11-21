// T-035: the demo workspace's reply drafts: one per demo reply that asks for
// an answer, as drafting stores them, rewritten (never doubled) when the
// seed runs again.
import { asc, createDatabase, draftVersions, drafts } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 15);
const now = () => NOW;

describe("demo drafts", () => {
  it("T-035 drafts each demo reply that asks for an answer, once, with its versions", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const rows = await workspace.select(drafts);
    const byIntent = new Map(rows.map((row) => [row.intent, row]));
    expect([...byIntent.keys()].sort()).toEqual(["interested", "not_now", "question", "referral"]);
    expect(byIntent.get("interested")).toMatchObject({
      status: "needs_approval",
      replyMode: "full",
      version: 1,
    });
    expect(byIntent.get("question")).toMatchObject({
      status: "needs_input",
      statusReason: "check_failed",
      version: 2,
      failedChecks: ["product_claim_unmatched"],
    });
    expect(byIntent.get("referral")).toMatchObject({
      status: "needs_approval",
      replyMode: "short",
    });
    for (const row of rows) {
      const thread = result.data.threads.find((each) => each.id === row.threadId);
      const reply = thread?.messages.filter((message) => message.direction === "inbound").at(-1);
      expect(row.messageId).toBe(reply?.id);
    }
    const versions = await workspace.select(draftVersions, {
      orderBy: [asc(draftVersions.draftId), asc(draftVersions.version)],
    });
    expect(versions).toHaveLength(5);
    const priya = versions.find((each) => each.draftId === byIntent.get("interested")?.id);
    expect(priya?.body).toMatch(/^Hi Priya,\n\nYes, InvoiceBot works with QuickBooks Online\./);
    expect(priya?.body).not.toContain(result.data.sender.name);
  });
});
