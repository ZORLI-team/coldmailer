// T-036: the drafts API end to end in the Workers pool, with BuildBase (the
// fake) deciding each caller's keys: who may approve (AC-F030-1), reading a
// thread's draft, approving and undoing (AC-F030-2), editing, rewriting and
// discarding.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { BODY, mailboxOf, team, waitingDraftIn, type Team } from "./fixtures/team.ts";

const api = useWebhooksApi();

interface DraftAnswer {
  draft: {
    id: string;
    status: string;
    version: number;
    body: string | null;
    canApprove: boolean;
    approval: { state: string; approvedBy: string; sendAt: number; edited: boolean } | null;
  };
}

const post = (body: unknown = {}) => ({ method: "POST", body: JSON.stringify(body) });

async function approve(t: Team, user: Team["member"], draftId: string): Promise<Response> {
  return await t.as(user, `/v1/drafts/${draftId}/approve`, post({ version: 1 }));
}

describe("who may approve", () => {
  it("AC-F030-1 a private mailbox's drafts are approved by its owner only", async () => {
    const t = await team(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { draftId } = await waitingDraftIn(t.workspaceId, mailbox.id);

    // An admin sees that the mailbox exists, never its drafts; others do not know it.
    expect((await approve(t, t.admin, draftId)).status).toBe(403);
    expect((await approve(t, t.colleague, draftId)).status).toBe(404);
    expect((await approve(t, t.reviewer, draftId)).status).toBe(404);
    const approved = await approve(t, t.member, draftId);
    expect(approved.status).toBe(200);
    const { draft } = await approved.json<DraftAnswer>();
    expect(draft.status).toBe("approved");
    expect(draft.approval).toMatchObject({ state: "pending", approvedBy: t.member._id });
  });

  it("AC-F030-1 a shared mailbox's drafts are approved by its owner, admins and reviewers, not other members", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const byMember = await waitingDraftIn(t.workspaceId, shared.id);
    expect((await approve(t, t.member, byMember.draftId)).status).toBe(403);
    const read = await t.as(t.member, `/v1/drafts/${byMember.draftId}`);
    expect((await read.json<DraftAnswer>()).draft.canApprove).toBe(false);

    for (const user of [t.colleague, t.admin, t.reviewer]) {
      const { draftId } = await waitingDraftIn(t.workspaceId, shared.id);
      const reading = await t.as(user, `/v1/drafts/${draftId}`);
      expect((await reading.json<DraftAnswer>()).draft.canApprove).toBe(true);
      expect((await approve(t, user, draftId)).status).toBe(200);
    }
  });
});

describe("drafts waiting in shared mailboxes", () => {
  it("AC-F030-1 admins and reviewers list the shared drafts waiting for approval; members may not", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const personal = await mailboxOf(t.workspaceId, t.member, "personal");
    const waiting = await waitingDraftIn(t.workspaceId, shared.id);
    await waitingDraftIn(t.workspaceId, personal.id);
    for (const user of [t.reviewer, t.admin]) {
      const listed = await t.as(user, "/v1/drafts/waiting");
      expect(listed.status).toBe(200);
      const page = await listed.json<{ items: { id: string }[]; next: number | null }>();
      expect(page).toEqual({
        items: [expect.objectContaining({ id: waiting.draftId })],
        next: null,
        nextCursor: null,
      });
    }
    expect((await t.as(t.member, "/v1/drafts/waiting")).status).toBe(403);
  });
});

describe("the drafts API", () => {
  it("AC-F030-2 reads a thread's draft, approves it and undoes the approval", async () => {
    const t = await team(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { threadId, draftId } = await waitingDraftIn(t.workspaceId, mailbox.id);

    const found = await t.as(t.member, `/v1/drafts?threadId=${threadId}`);
    expect(found.status).toBe(200);
    expect((await found.json<DraftAnswer>()).draft).toMatchObject({
      id: draftId,
      status: "needs_approval",
      body: BODY,
      canApprove: true,
      approval: null,
    });
    expect((await approve(t, t.member, draftId)).status).toBe(200);
    const undone = await t.as(t.member, `/v1/drafts/${draftId}/undo`, post());
    expect(undone.status).toBe(200);
    expect((await undone.json<DraftAnswer>()).draft).toMatchObject({
      status: "needs_approval",
      approval: { state: "undone" },
    });
    const again = await t.as(t.member, `/v1/drafts/${draftId}/undo`, post());
    expect(again.status).toBe(409);
  });

  it("edits a draft into a new version, lists its versions and discards it", async () => {
    const t = await team(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { draftId } = await waitingDraftIn(t.workspaceId, mailbox.id);

    const edited = await t.as(t.member, `/v1/drafts/${draftId}/body`, {
      method: "PUT",
      body: JSON.stringify({ version: 1, body: "Hi Priya, could a 15-minute call work?" }),
    });
    expect(edited.status).toBe(200);
    expect((await edited.json<DraftAnswer>()).draft).toMatchObject({
      version: 2,
      body: "Hi Priya, could a 15-minute call work?",
    });
    const stale = await t.as(
      t.member,
      `/v1/drafts/${draftId}/rewrite`,
      post({ version: 1, instruction: "Shorter" }),
    );
    expect(stale.status).toBe(409);
    const versions = await t.as(t.member, `/v1/drafts/${draftId}/versions`);
    const page = await versions.json<{ items: { version: number; provider: string }[] }>();
    expect(page.items.map((item) => [item.version, item.provider])).toEqual([
      [2, "person"],
      [1, "workers-ai"],
    ]);
    const discarded = await t.as(t.member, `/v1/drafts/${draftId}/discard`, post({ version: 2 }));
    expect((await discarded.json<DraftAnswer>()).draft.status).toBe("discarded");
    expect((await approve(t, t.member, draftId)).status).toBe(409);
  });

  it("AC-F030-1 reading needs the thread's mailbox to be readable", async () => {
    const t = await team(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { threadId, draftId } = await waitingDraftIn(t.workspaceId, mailbox.id);
    expect((await t.as(t.colleague, `/v1/drafts/${draftId}`)).status).toBe(404);
    expect((await t.as(t.colleague, `/v1/drafts?threadId=${threadId}`)).status).toBe(404);
    expect((await t.as(t.admin, `/v1/drafts/${draftId}`)).status).toBe(403);
  });
});
