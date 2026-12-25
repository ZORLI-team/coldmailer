// T-088: starting a reply draft in a thread that has none, through
// `POST /v1/threads/{id}/draft` with the real guards (BuildBase, the fake,
// decides each caller's keys): from the caller's text or by the drafting
// pipeline; it waits for a person's approval and nothing is sent; an open
// draft, an unlabelled or closing message and an answered one are refused.
import { auditLog, draftApprovals, drafts, eq, outboxEvents } from "@ce/db";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { keepBuiltInAi } from "../../platform/provisioning/fixtures/built-in-ai.ts";
import { database } from "../inbox/fixtures/inbox.ts";
import { labelled, storedThread, type StoredThread } from "../inbox/fixtures/threads.ts";
import { mailboxOf, team, waitingDraftIn, type Team } from "./fixtures/team.ts";

const api = useWebhooksApi();

const NOW = Date.now();
const REPLY = "Hi Priya,\n\nYes, it works with QuickBooks Online. Would Tuesday suit you?";

interface DraftAnswer {
  draft: { id: string; status: string; version: number; body: string | null; approval: unknown };
}
interface ErrorAnswer {
  error: { code: string; details?: Record<string, unknown> };
}

async function repliedThread(
  t: Team,
  owner: Team["member"],
  scope: "personal" | "shared",
  intent: string | null = "question",
): Promise<StoredThread> {
  const mailbox = await mailboxOf(t.workspaceId, owner, scope);
  const thread = await storedThread(t.workspaceId, mailbox, "Invoices in QuickBooks", [
    {
      direction: "outbound",
      from: mailbox.address,
      to: "priya@copperleaf.example",
      at: NOW - 2,
      text: "Hello Priya",
    },
    {
      direction: "inbound",
      from: "priya@copperleaf.example",
      to: mailbox.address,
      at: NOW - 1,
      text: "Does it work with QuickBooks?",
    },
  ]);
  if (intent !== null) await labelled(t.workspaceId, thread, { intent, status: "completed" });
  return thread;
}

const start = (t: Team, user: Team["member"], threadId: string, body: unknown) =>
  t.as(user, `/v1/threads/${threadId}/draft`, { method: "POST", body: JSON.stringify(body) });

async function code(response: Response): Promise<string> {
  return (await response.json<ErrorAnswer>()).error.code;
}

describe("starting a reply draft", () => {
  it("T-088 a person's text becomes the thread's draft, waiting for approval; nothing is sent", async () => {
    const t = await team(api);
    const thread = await repliedThread(t, t.member, "personal");
    const response = await start(t, t.member, thread.threadId, { body: REPLY });
    expect(response.status).toBe(201);
    const { draft } = await response.json<DraftAnswer>();
    expect(draft).toMatchObject({
      status: "needs_approval",
      version: 1,
      body: REPLY,
      approval: null,
    });

    const repository = database().forWorkspace(t.workspaceId);
    const [row] = await repository.select(drafts, { where: eq(drafts.id, draft.id) });
    expect(row).toMatchObject({
      threadId: thread.threadId,
      messageId: thread.messageIds.at(-1),
      intent: "question",
      replyMode: "full",
    });
    expect(
      await repository.select(draftApprovals, { where: eq(draftApprovals.draftId, draft.id) }),
    ).toEqual([]);
    const events = await repository.select(outboxEvents);
    const types = events.map((event) => event.type);
    expect(types).toContain("draft.created");
    expect(types).not.toContain("draft.approved");
    const audit = await repository.select(auditLog, {
      where: eq(auditLog.subject, `draft:${draft.id}`),
    });
    expect(audit.map((entry) => [entry.action, entry.actor])).toEqual([
      ["draft.requested", t.member._id],
    ]);
    // It is the thread's draft now: the app and agents read it, and a second request is refused.
    const read = await t.as(t.member, `/v1/drafts?threadId=${thread.threadId}`);
    expect((await read.json<DraftAnswer>()).draft.id).toBe(draft.id);
    const again = await start(t, t.member, thread.threadId, { body: REPLY });
    expect(again.status).toBe(409);
    expect(await code(again)).toBe("approval.draft_open");
  });

  it("T-088 without a text, the drafting pipeline writes it; with no model it needs input", async () => {
    const t = await team(api);
    await keepBuiltInAi(database(), t.workspaceId);
    const thread = await repliedThread(t, t.member, "personal", "not_now");
    const response = await start(t, t.member, thread.threadId, {
      instruction: "Offer a call next month.",
    });
    expect(response.status).toBe(201);
    const { draft } = await response.json<DraftAnswer>();
    expect(draft.status).toBe("needs_input");
    const [row] = await database()
      .forWorkspace(t.workspaceId)
      .select(drafts, { where: eq(drafts.id, draft.id) });
    expect(row).toMatchObject({ statusReason: "no_model", replyMode: "short" });
  });

  it("T-088 refuses a thread with an open draft, naming it", async () => {
    const t = await team(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { threadId, draftId } = await waitingDraftIn(t.workspaceId, mailbox.id);
    const response = await start(t, t.member, threadId, { body: REPLY });
    expect(response.status).toBe(409);
    expect(await response.json<ErrorAnswer>()).toMatchObject({
      error: { code: "approval.draft_open", details: { draftId } },
    });
  });

  it("T-088 refuses an unlabelled, closing or already answered message", async () => {
    const t = await team(api);
    const unlabelled = await repliedThread(t, t.member, "personal", null);
    expect(await code(await start(t, t.member, unlabelled.threadId, { body: REPLY }))).toBe(
      "approval.nothing_to_answer",
    );
    const closed = await repliedThread(t, t.member, "personal", "unsubscribe");
    expect(await code(await start(t, t.member, closed.threadId, { body: REPLY }))).toBe(
      "approval.thread_closed",
    );
    // CR-139: an out-of-office answer would reach only the auto-responder.
    const away = await repliedThread(t, t.member, "personal", "out_of_office");
    expect(await code(await start(t, t.member, away.threadId, { body: REPLY }))).toBe(
      "approval.automatic_reply",
    );
    const answered = await repliedThread(t, t.member, "personal");
    const created = await start(t, t.member, answered.threadId, { body: REPLY });
    const { draft } = await created.json<DraftAnswer>();
    const discarded = await t.as(t.member, `/v1/drafts/${draft.id}/discard`, {
      method: "POST",
      body: JSON.stringify({ version: 1 }),
    });
    expect(discarded.status).toBe(200);
    expect(await code(await start(t, t.member, answered.threadId, { body: REPLY }))).toBe(
      "approval.already_answered",
    );
  });

  it("T-088 checks the text as an edit is checked, and takes a text or an instruction, not both", async () => {
    const t = await team(api);
    const thread = await repliedThread(t, t.member, "personal");
    const slots = await start(t, t.member, thread.threadId, { body: "Hi {{firstName}}" });
    expect(slots.status).toBe(400);
    expect(await code(slots)).toBe("approval.body_invalid");
    const both = await start(t, t.member, thread.threadId, { body: REPLY, instruction: "Shorter" });
    expect(both.status).toBe(400);
  });

  it("CL-SEC-01 T-088 needs what editing a draft needs: a private mailbox's owner, or in a shared one its owner, admins and reviewers", async () => {
    const t = await team(api);
    const own = await repliedThread(t, t.member, "personal");
    expect((await start(t, t.colleague, own.threadId, { body: REPLY })).status).toBe(404);
    expect((await start(t, t.admin, own.threadId, { body: REPLY })).status).toBe(403);
    const shared = await repliedThread(t, t.colleague, "shared");
    expect((await start(t, t.member, shared.threadId, { body: REPLY })).status).toBe(403);
    expect((await start(t, t.reviewer, shared.threadId, { body: REPLY })).status).toBe(201);
    const missing = `thr_${"0".repeat(26)}`;
    expect((await start(t, t.member, missing, { body: REPLY })).status).toBe(404);
  });
});
