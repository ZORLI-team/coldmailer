// CR-139 (AC-F030-1): a shared mailbox's thread has one assignee, who may
// approve its drafts. A member who sends from shared mailboxes takes a free
// thread or gives back their own; Owners and Admins assign anyone; a private
// mailbox's threads have none. "Assigned to me" lists a member's threads.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { mailboxOf, team, waitingDraftIn, type Team } from "./fixtures/team.ts";

const api = useWebhooksApi();

const put = (userId: string | null) => ({ method: "PUT", body: JSON.stringify({ userId }) });

async function assign(t: Team, user: Team["member"], threadId: string, to: string | null) {
  return await t.as(user, `/v1/threads/${threadId}/assignee`, put(to));
}

async function approve(t: Team, user: Team["member"], draftId: string): Promise<Response> {
  return await t.as(user, `/v1/drafts/${draftId}/approve`, {
    method: "POST",
    body: JSON.stringify({ version: 1 }),
  });
}

async function codeOf(response: Response): Promise<string> {
  return (await response.json<{ error: { code: string } }>()).error.code;
}

describe("a shared thread's assignee", () => {
  it("CR-139 the assignee approves the thread's drafts; only admins reassign it", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const { draftId, threadId } = await waitingDraftIn(t.workspaceId, shared);
    expect((await approve(t, t.member, draftId)).status).toBe(403);

    const taken = await assign(t, t.member, threadId, t.member._id);
    expect(taken.status).toBe(200);
    expect(await taken.json()).toMatchObject({ threadId, assignedTo: t.member._id });
    const read = await t.as(t.member, `/v1/drafts/${draftId}`);
    expect((await read.json<{ draft: { canApprove: boolean } }>()).draft.canApprove).toBe(true);

    // Another member may neither take it nor hand it on; an admin may.
    const refused = await assign(t, t.colleague, threadId, t.colleague._id);
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe("inbox.assign_not_allowed");
    expect((await assign(t, t.member, threadId, t.colleague._id)).status).toBe(403);
    expect((await assign(t, t.admin, threadId, t.colleague._id)).status).toBe(200);

    const mine = await t.as(t.colleague, "/v1/threads?view=all&assigned=me");
    const page = await mine.json<{ items: { id: string; assignedTo: string | null }[] }>();
    expect(page.items).toEqual([
      expect.objectContaining({ id: threadId, assignedTo: t.colleague._id }),
    ]);
    const theirs = await t.as(t.member, "/v1/threads?view=all&assigned=me");
    expect((await theirs.json<{ items: unknown[] }>()).items).toEqual([]);

    // The member it was taken from no longer approves; the new assignee gives it back.
    expect((await approve(t, t.member, draftId)).status).toBe(403);
    expect((await assign(t, t.colleague, threadId, null)).status).toBe(200);
  });

  it("CR-139 a private mailbox's thread has no assignee", async () => {
    const t = await team(api);
    const personal = await mailboxOf(t.workspaceId, t.member, "personal");
    const { threadId } = await waitingDraftIn(t.workspaceId, personal);
    const refused = await assign(t, t.member, threadId, t.member._id);
    expect(refused.status).toBe(422);
    expect(await codeOf(refused)).toBe("inbox.not_shared");
  });

  it("CR-139 a reviewer, who does not send from shared mailboxes, may not take a thread", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.colleague, "shared");
    const { threadId } = await waitingDraftIn(t.workspaceId, shared);
    expect((await assign(t, t.reviewer, threadId, t.reviewer._id)).status).toBe(403);
  });
});
