// T-034: the inbox API end to end in the Workers pool, with BuildBase (the
// fake) deciding each caller's keys: the thread list over visible mailboxes
// (AC-F028-1), counts from counters (AC-F028-2), search (AC-F028-3), a
// thread's content behind `authorizeContentRead`, and a person picking the intent.
import { INBOX_PAGE_SIZE } from "@ce/core/constants";
import { MS_PER_HOUR } from "@ce/core/time";
import { asc, auditLog, eq, outboxEvents, triageResults } from "@ce/db";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { isSuppressed } from "../suppression/index.ts";
import { database, mailboxOf, T0, team, type Team } from "./fixtures/inbox.ts";
import { consume, labelled, storedThread } from "./fixtures/threads.ts";

const api = useWebhooksApi();

interface Page {
  items: { id: string; mailboxId: string; intent: string | null; needsReply: boolean }[];
  next: string | null;
}

async function page(t: Team, user: Team["member"], path: string): Promise<Page> {
  const response = await t.as(user, path);
  expect(response.status, path).toBe(200);
  return await response.json<Page>();
}

const ids = (listed: Page) => listed.items.map((item) => item.id);

/** One reply thread in a mailbox, indexed. */
async function replyIn(
  t: Team,
  mailbox: { id: Parameters<typeof storedThread>[1]["id"]; address: string },
  from: string,
  at: number,
  text = "What does it cost?",
) {
  const thread = await storedThread(t.workspaceId, mailbox, `Hello from ${from}`, [
    { direction: "outbound", from: mailbox.address, to: from, at: at - MS_PER_HOUR, text: "Hi" },
    { direction: "inbound", from, to: mailbox.address, at, text },
  ]);
  await consume(thread.matched);
  return thread;
}

describe("GET /v1/threads", () => {
  it("AC-F028-1 lists the threads of visible mailboxes, newest activity first, a page at a time", async () => {
    const t = await team(api);
    // Shared by a colleague: Team, not My inbox, for the member.
    const shared = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const mine = await mailboxOf(t.workspaceId, t.member, "personal");
    const theirs = await mailboxOf(t.workspaceId, t.colleague, "personal");
    const older = await replyIn(t, shared, "ana@fieldnote.co", T0);
    const newer = await replyIn(t, mine, "tom@harbor.co", T0 + MS_PER_HOUR);
    const hidden = await replyIn(t, theirs, "lena@lumen.co", T0 + 2 * MS_PER_HOUR);

    expect(ids(await page(t, t.member, "/v1/threads"))).toEqual([newer.threadId, older.threadId]);
    expect(ids(await page(t, t.member, "/v1/threads?view=mine"))).toEqual([newer.threadId]);
    expect(ids(await page(t, t.member, "/v1/threads?view=team"))).toEqual([older.threadId]);
    expect(ids(await page(t, t.member, `/v1/threads?mailboxId=${shared.id}`))).toEqual([
      older.threadId,
    ]);
    // The colleague's private mailbox is theirs alone; the reviewer sees shared mail only.
    expect(ids(await page(t, t.colleague, "/v1/threads"))).toEqual([
      hidden.threadId,
      older.threadId,
    ]);
    expect(ids(await page(t, t.reviewer, "/v1/threads"))).toEqual([older.threadId]);
  });

  it("AC-F028-1 pages by (last activity, id) and filters by counter", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const threads = [];
    for (let at = 0; at < INBOX_PAGE_SIZE + 2; at += 1) {
      const thread = await storedThread(t.workspaceId, shared, `Thread ${at}`, [
        {
          direction: "outbound",
          from: shared.address,
          to: `p${at}@example.co`,
          at: T0 + at,
          text: "Hi",
        },
      ]);
      threads.push(thread);
    }
    await consume(threads.flatMap((thread) => thread.matched));
    const first = await page(t, t.member, "/v1/threads");
    expect(first.items).toHaveLength(INBOX_PAGE_SIZE);
    expect(first.next).not.toBeNull();
    const second = await page(t, t.member, `/v1/threads?before=${first.next ?? ""}`);
    expect(second.next).toBeNull();
    expect([...ids(first), ...ids(second)]).toEqual(
      threads.map((thread) => thread.threadId).reverse(),
    );
    expect(ids(await page(t, t.member, "/v1/threads?filter=needs_reply"))).toEqual([]);
    expect((await t.as(t.member, "/v1/threads?filter=everything")).status).toBe(400);
    expect((await t.as(t.member, "/v1/threads?before=yesterday")).status).toBe(400);
  }, 20_000); // Over a page of real events, one by one: a busy CI runner needs more than 5 s.

  it("AC-F028-1 CL-SEC-05 admins see that a private mailbox has threads, and read them only when allowed, audited", async () => {
    const t = await team(api);
    const privateBox = await mailboxOf(t.workspaceId, t.member, "personal");
    const thread = await replyIn(t, privateBox, "priya@copperleaf.example", T0);
    expect(ids(await page(t, t.admin, "/v1/threads"))).toEqual([]);
    const counts = await (
      await t.as(t.admin, "/v1/threads/counts")
    ).json<{ counts: Record<string, number> }>();
    expect(counts.counts).toMatchObject({ all: 1, needs_reply: 1 });
    expect((await t.as(t.admin, `/v1/threads/${thread.threadId}`)).status).toBe(403);
    expect((await t.as(t.colleague, `/v1/threads/${thread.threadId}`)).status).toBe(404);

    const allowed = await t.as(t.admin, "/v1/settings/private_mailboxes", {
      method: "PUT",
      body: JSON.stringify({ value: { adminsCanReadContent: true }, version: 0 }),
    });
    expect(allowed.status).toBe(200);
    expect(ids(await page(t, t.admin, "/v1/threads"))).toEqual([thread.threadId]);
    expect((await t.as(t.admin, `/v1/threads/${thread.threadId}`)).status).toBe(200);
    const audit = await database()
      .forWorkspace(t.workspaceId)
      .select(auditLog, { where: eq(auditLog.action, "private_content.read") });
    expect(audit.map((row) => row.subject)).toEqual([
      `mailbox:${privateBox.id}`,
      `mailbox:${privateBox.id}`,
    ]);
    // CR-123 PERF-8: refreshing the list within the audit period adds no row, but opening
    // the thread again adds one.
    await page(t, t.admin, "/v1/threads");
    expect((await t.as(t.admin, `/v1/threads/${thread.threadId}`)).status).toBe(200);
    const after = await database()
      .forWorkspace(t.workspaceId)
      .select(auditLog, { where: eq(auditLog.action, "private_content.read") });
    expect(after).toHaveLength(3);
  });
});

describe("GET /v1/threads/counts", () => {
  it("AC-F028-2 answers each filter's count from the counters, per view", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const mine = await mailboxOf(t.workspaceId, t.member, "personal");
    const one = await replyIn(t, shared, "ana@fieldnote.co", T0);
    await replyIn(t, mine, "tom@harbor.co", T0 + MS_PER_HOUR);
    await consume([
      await labelled(t.workspaceId, one, { status: "completed", intent: "interested" }),
    ]);
    const counts = async (path: string) =>
      (await (await t.as(t.member, path)).json<{ counts: Record<string, number> }>()).counts;
    expect(await counts("/v1/threads/counts")).toMatchObject({
      all: 2,
      needs_reply: 2,
      needs_review: 0,
      interested: 1,
    });
    expect(await counts("/v1/threads/counts?view=mine")).toMatchObject({ all: 1, interested: 0 });
  });
});

describe("GET /v1/threads/{id}", () => {
  it("CR-028 answers the thread's messages, oldest first, with their newest text and the label", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const thread = await replyIn(
      t,
      shared,
      "ana@fieldnote.co",
      T0,
      "Can we talk Tuesday?\n\nOn Mon, Sam wrote:\n> Hi",
    );
    await consume([
      await labelled(t.workspaceId, thread, { status: "completed", intent: "meeting_request" }),
    ]);
    const response = await t.as(t.reviewer, `/v1/threads/${thread.threadId}`);
    expect(response.status).toBe(200);
    const body = await response.json<{
      thread: { id: string; intent: string };
      messages: { direction: string; from: string; text: string | null }[];
      triage: { intent: string; summary: string };
    }>();
    expect(body.thread).toMatchObject({ id: thread.threadId, intent: "meeting_request" });
    expect(body.messages.map((message) => [message.direction, message.text])).toEqual([
      ["outbound", "Hi"],
      ["inbound", "Can we talk Tuesday?"],
    ]);
    expect(body.triage).toMatchObject({
      intent: "meeting_request",
      summary: "Asks what it costs.",
    });
  });
});

describe("PUT /v1/threads/{id}/intent", () => {
  it("CR-052 a person picks the intent of a Needs a look thread; the label is kept and its actions announced", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const thread = await replyIn(t, shared, "ana@fieldnote.co", T0);
    await consume([
      await labelled(t.workspaceId, thread, { status: "needs_review", intent: null }),
    ]);
    const picked = await t.as(t.member, `/v1/threads/${thread.threadId}/intent`, {
      method: "PUT",
      body: JSON.stringify({ intent: "question" }),
    });
    expect(picked.status).toBe(200);
    expect((await picked.json<{ triage: object }>()).triage).toMatchObject({
      status: "completed",
      intent: "question",
      source: "person",
    });
    const repository = database().forWorkspace(t.workspaceId);
    const [row] = await repository.select(triageResults, {
      where: eq(triageResults.threadId, thread.threadId),
    });
    expect(row).toMatchObject({ source: "person", intent: "question", actions: ["stop_company"] });
    const events = await repository.select(outboxEvents, {
      where: eq(outboxEvents.type, "triage.completed"),
      orderBy: [asc(outboxEvents.occurredAt)],
    });
    expect(events.map((event) => event.payload)).toEqual([
      expect.objectContaining({
        intent: "question",
        source: "person",
        actions: ["stop_company"],
        reply: "full",
      }),
    ]);
    await consume(
      events.map((event) => ({
        id: event.id,
        type: event.type,
        version: event.version,
        occurredAt: event.occurredAt,
        workspaceId: event.workspaceId,
        subject: event.subject,
        actor: event.actor,
        correlationId: event.correlationId,
        causationId: event.causationId,
        payload: event.payload as Record<string, unknown>,
      })),
    );
    const counts = await (
      await t.as(t.member, "/v1/threads/counts")
    ).json<{ counts: Record<string, number> }>();
    expect(counts.counts).toMatchObject({ needs_review: 0, question: 1 });
    expect(
      (
        await t.as(t.reviewer, `/v1/threads/${thread.threadId}/intent`, {
          method: "PUT",
          body: JSON.stringify({ intent: "question" }),
        })
      ).status,
    ).toBe(403);
  });

  it("CR-052 picking unsubscribe suppresses the sender; a thread without a triaged reply has nothing to label", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const thread = await replyIn(t, shared, "stop@fieldnote.co", T0);
    await consume([
      await labelled(t.workspaceId, thread, { status: "needs_review", intent: null }),
    ]);
    const put = (threadId: string, intent: string) =>
      t.as(t.member, `/v1/threads/${threadId}/intent`, {
        method: "PUT",
        body: JSON.stringify({ intent }),
      });
    expect((await put(thread.threadId, "unsubscribe")).status).toBe(200);
    expect(await isSuppressed(database(), "stop@fieldnote.co")).toBe(true);
    expect((await put(thread.threadId, "bounce")).status).toBe(400);
    const quiet = await replyIn(t, shared, "ana@fieldnote.co", T0);
    const none = await put(quiet.threadId, "interested");
    expect(none.status).toBe(409);
    expect((await none.json<{ error: { code: string } }>()).error.code).toBe(
      "inbox.nothing_to_label",
    );
  });

  it("CR-139 an agent may not pick a label that lets follow-ups go on, and its labels are the agent's", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const thread = await replyIn(t, shared, "ana@fieldnote.co", T0);
    await consume([
      await labelled(t.workspaceId, thread, { status: "needs_review", intent: null }),
    ]);
    const asAgent = (intent: string) =>
      t.as(t.member, `/v1/threads/${thread.threadId}/intent`, {
        method: "PUT",
        headers: { "X-Written-By": "agent" },
        body: JSON.stringify({ intent }),
      });
    for (const intent of ["auto_reply", "out_of_office", "not_now"]) {
      const refused = await asAgent(intent);
      expect(refused.status).toBe(403);
      expect(await refused.json()).toMatchObject({ error: { code: "inbox.agent_may_not_resume" } });
    }
    const picked = await asAgent("not_interested");
    expect(picked.status).toBe(200);
    expect((await picked.json<{ triage: object }>()).triage).toMatchObject({ source: "agent" });
  });
});
