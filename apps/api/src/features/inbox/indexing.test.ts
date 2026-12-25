// T-034: the inbox's handlers in the Workers pool, on local D1 and R2: the
// thread index (AC-F028-1), the counters they keep (AC-F028-2) and the
// search index (AC-F028-3), from `thread.matched` and the triage events.
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { asc, eq, inboxSearchDocuments, matchesFullText } from "@ce/db";
import { MS_PER_HOUR } from "@ce/core/time";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { database, mailboxOf, T0, team } from "./fixtures/inbox.ts";
import { consume, inboxOf, labelled, storedThread, threadRow } from "./fixtures/threads.ts";
import { SEARCH_INDEX } from "./search.ts";

const api = useWebhooksApi();
const PROSPECT = "priya@copperleaf.example";

async function inbox() {
  const t = await team(api);
  const mailbox = await mailboxOf(t.workspaceId, t.member, "shared");
  const replied = await storedThread(t.workspaceId, mailbox, "Chasing retainer invoices", [
    { direction: "outbound", from: mailbox.address, to: PROSPECT, at: T0, text: "Hi Priya" },
    {
      direction: "inbound",
      from: PROSPECT,
      to: mailbox.address,
      at: T0 + 2 * MS_PER_HOUR,
      text: "Does it work with QuickBooks Online?",
    },
  ]);
  const waiting = await storedThread(t.workspaceId, mailbox, "Billing at Northwind", [
    {
      direction: "outbound",
      from: mailbox.address,
      to: "daniel@northwind.example",
      at: T0 + MS_PER_HOUR,
      text: "Hi Daniel",
    },
  ]);
  return { t, mailbox, replied, waiting };
}

describe("the thread index", () => {
  it("AC-F028-1 AC-F028-2 each matched message updates its thread's row and the mailbox's counters", async () => {
    const { t, mailbox, replied, waiting } = await inbox();
    await consume([...replied.matched, ...waiting.matched]);
    const { rows, counts } = await inboxOf(t.workspaceId);
    expect(
      rows.map((row) => [row.threadId, row.messageCount, row.lastDirection, row.needsReply]),
    ).toEqual([
      [waiting.threadId, 1, "outbound", false],
      [replied.threadId, 2, "inbound", true],
    ]);
    const row = await threadRow(t.workspaceId, replied.threadId);
    expect(row).toMatchObject({
      mailboxId: mailbox.id,
      subject: "Chasing retainer invoices",
      participants: [PROSPECT],
      lastActivityAt: T0 + 2 * MS_PER_HOUR,
      lastInboundAt: T0 + 2 * MS_PER_HOUR,
      latestMessageId: replied.messageIds[1],
      intent: null,
      triageStatus: null,
    });
    expect(counts(mailbox.id)).toEqual({ all: 2, needs_reply: 1 });
  });

  it("AC-F028-2 triage labels move a thread between counters, and a person's pick moves it again", async () => {
    const { t, mailbox, replied, waiting } = await inbox();
    await consume([...replied.matched, ...waiting.matched]);
    await consume([
      await labelled(t.workspaceId, replied, { status: "needs_review", intent: "question" }),
    ]);
    expect((await inboxOf(t.workspaceId)).counts(mailbox.id)).toEqual({
      all: 2,
      needs_reply: 1,
      needs_review: 1,
      question: 1,
    });

    const db = database();
    const { triageResults } = await import("@ce/db");
    await db.batch([
      db
        .forWorkspace(t.workspaceId)
        .update(
          triageResults,
          { status: "completed", intent: "not_interested", source: "person" },
          eq(triageResults.threadId, replied.threadId),
        ),
    ]);
    await consume([await relabelEvent(t.workspaceId, replied)]);
    const after = await inboxOf(t.workspaceId);
    // Not interested asks for no reply, so the thread no longer waits for one.
    expect(after.counts(mailbox.id)).toEqual({ all: 2, not_interested: 1 });
    expect(await threadRow(t.workspaceId, replied.threadId)).toMatchObject({
      intent: "not_interested",
      triageStatus: "completed",
      needsReply: false,
    });
  });

  it("AC-F028-2 CL-EVENT-03 redelivered and out-of-order events count each thread once", async () => {
    const { t, mailbox, replied, waiting } = await inbox();
    const label = await labelled(t.workspaceId, replied, {
      status: "completed",
      intent: "interested",
    });
    // The label before the messages, the second message before the first, then everything again.
    await consume([label, ...[...replied.matched].reverse(), ...waiting.matched]);
    await consume([label, ...replied.matched, ...waiting.matched]);
    const { rows, counts } = await inboxOf(t.workspaceId);
    expect(rows).toHaveLength(2);
    expect(counts(mailbox.id)).toEqual({ all: 2, needs_reply: 1, interested: 1 });
    // The counters equal a recount of the rows.
    expect(rows.filter((row) => row.needsReply)).toHaveLength(1);
  });
});

describe("the search index", () => {
  it("AC-F028-3 indexes subject, sender, recipients and cleaned text; the text is not kept in the row", async () => {
    const { t, replied } = await inbox();
    await consume(replied.matched);
    const repository = database().forWorkspace(t.workspaceId);
    const documents = await repository.select(inboxSearchDocuments, {
      orderBy: [asc(inboxSearchDocuments.seq)],
    });
    expect(documents.map((row) => [row.messageId, row.sender, row.body])).toEqual([
      [replied.messageIds[0], expect.stringContaining("@trybrightside.example"), ""],
      [replied.messageIds[1], PROSPECT, ""],
    ]);
    const found = async (query: string) =>
      (
        await repository.select(inboxSearchDocuments, {
          where: matchesFullText(inboxSearchDocuments.seq, SEARCH_INDEX, query),
        })
      ).map((row) => row.messageId);
    expect(await found('"quickbooks"*')).toEqual([replied.messageIds[1]]);
    expect(await found('sender : "copperleaf.example"')).toEqual([replied.messageIds[1]]);
    expect(await found('recipients : "priya@copperleaf.example"')).toEqual([replied.messageIds[0]]);
    expect(await found('"retainer"*')).toHaveLength(2);
    // Raw copies stay in R2 only.
    expect(
      await env.BLOBS.head(`raw/${t.workspaceId}/${replied.messageIds[1]}.eml`),
    ).not.toBeNull();
  });
});

async function relabelEvent(
  workspaceId: Parameters<typeof labelled>[0],
  thread: Parameters<typeof labelled>[1],
) {
  const { createEvent, getEvent } = await import("@ce/core/events");
  const { newId } = await import("@ce/core/ids");
  const messageId = thread.messageIds.at(-1) ?? newId("msg");
  return createEvent(getEvent("triage.completed"), {
    workspaceId,
    subject: `message:${messageId}`,
    correlationId: newId("cor"),
    payload: {
      messageId,
      threadId: thread.threadId,
      mailboxId: thread.mailboxId,
      contactId: null,
      companyId: null,
      intent: "not_interested",
      confidence: null,
      source: "person",
      actions: ["stop_contact", "close_contact"],
      reply: "none",
      resumeOn: null,
      followUpOn: null,
    },
  });
}
