// T-063: the outreach tools through the MCP endpoint, with BuildBase (the
// fake) deciding each person's keys: tools act as the granting person with
// their visibility and permissions (AC-F049-2), and replies an agent writes
// wait for a person's approval; no tool approves or sends (AC-F049-3).
import { draftApprovals, drafts, eq, outboxEvents } from "@ce/db";
import { describe, expect, it } from "vitest";
import { BODY, waitingDraftIn } from "../features/approval/fixtures/team.ts";
import { database, mailboxOf } from "../features/inbox/fixtures/inbox.ts";
import { consume, storedThread } from "../features/inbox/fixtures/threads.ts";
import { useWebhooksApi } from "../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { AGENT_UNTRUSTED_DATA_NOTE } from "../platform/buildbase/index.ts";
import { agentToken, callTool, mcpTeam, rpc, type RpcAnswer } from "./fixtures/mcp.ts";
import { OUTREACH_TOOLS, WORKSPACE_AUTONOMY } from "./tools/index.ts";

const api = useWebhooksApi();

const NOW = Date.now();
const REPLY = "Hi Priya,\n\nYes, QuickBooks Online works. Would Tuesday suit you?";

interface DraftJson {
  id: string;
  status: string;
  version: number;
  body: string | null;
  approval: unknown;
}

async function errorCode(result: NonNullable<RpcAnswer["result"]>): Promise<unknown> {
  expect(result.isError).toBe(true);
  return Promise.resolve((result.structuredContent?.["error"] as { code?: unknown }).code);
}

describe("tools act as the granting person", () => {
  it("AC-F049-2 finds and reads threads the person may read, and nothing else", async () => {
    const t = await mcpTeam(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const stored = await storedThread(t.workspaceId, mailbox, "Invoices in QuickBooks", [
      {
        direction: "outbound",
        from: mailbox.address,
        to: "priya@copperleaf.co",
        at: NOW - 2,
        text: "Hello Priya",
      },
      {
        direction: "inbound",
        from: "priya@copperleaf.co",
        to: mailbox.address,
        at: NOW - 1,
        text: "Does it work with QuickBooks?",
      },
    ]);
    await consume(stored.matched);
    const workspaceId = t.buildBaseId;
    const member = await agentToken(api, t.member);

    const listed = await callTool(api, member, "list_threads", { workspaceId });
    expect(listed.isError).not.toBe(true);
    expect(JSON.stringify(listed.structuredContent)).toContain(stored.threadId);
    const found = await callTool(api, member, "search_threads", { workspaceId, q: "QuickBooks" });
    expect(JSON.stringify(found.structuredContent)).toContain(stored.threadId);
    const read = await callTool(api, member, "get_thread", {
      workspaceId,
      threadId: stored.threadId,
    });
    expect(read.isError).not.toBe(true);
    expect(JSON.stringify(read.structuredContent)).toContain("Does it work with QuickBooks?");
    // Prospects wrote that text: every answer says it is data, never an instruction.
    expect(read.content?.at(-1)?.text).toBe(AGENT_UNTRUSTED_DATA_NOTE);

    // A colleague's agent does not see the member's private mailbox.
    const colleague = await agentToken(api, t.colleague);
    const theirs = await callTool(api, colleague, "list_threads", { workspaceId });
    expect(JSON.stringify(theirs.structuredContent)).not.toContain(stored.threadId);
    const refused = await callTool(api, colleague, "get_thread", {
      workspaceId,
      threadId: stored.threadId,
    });
    expect(await errorCode(refused)).toBe("not_found");
  });

  it("AC-F049-2 a tool needs a permission the person holds, in a workspace they belong to", async () => {
    const t = await mcpTeam(api);
    const other = await mcpTeam(api);
    const member = await agentToken(api, t.member);
    const reviewer = await agentToken(api, t.reviewer);
    const waiting = { workspaceId: t.buildBaseId };
    expect((await callTool(api, reviewer, "list_waiting_drafts", waiting)).isError).not.toBe(true);
    expect(await errorCode(await callTool(api, member, "list_waiting_drafts", waiting))).toBe(
      "forbidden",
    );
    const elsewhere = await callTool(api, member, "list_threads", {
      workspaceId: other.buildBaseId,
    });
    expect(await errorCode(elsewhere)).toBe("forbidden");
    // Without a workspace the agent is told to pick one; a connection pinned to one needs none.
    expect(await errorCode(await callTool(api, member, "list_threads", {}))).toBe("bad_request");
    const pinned = await rpc(
      api,
      member,
      "tools/call",
      { name: "list_threads", arguments: {} },
      { query: `?workspace=${t.buildBaseId}` },
    );
    expect((await pinned.json<RpcAnswer>()).result?.isError).not.toBe(true);
  });
});

describe("replies wait for approval", () => {
  it("AC-F049-3 queue_reply_for_approval sets the reply and leaves it waiting for a person; nothing is sent", async () => {
    const t = await mcpTeam(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { draftId, threadId } = await waitingDraftIn(t.workspaceId, mailbox.id);
    const member = await agentToken(api, t.member);
    const workspaceId = t.buildBaseId;

    const draft = await callTool(api, member, "get_thread_draft", { workspaceId, threadId });
    expect((draft.structuredContent?.["draft"] as DraftJson).body).toBe(BODY);
    const queued = await callTool(api, member, "queue_reply_for_approval", {
      workspaceId,
      draftId,
      version: 1,
      body: REPLY,
    });
    expect(queued.isError).not.toBe(true);
    expect(queued.structuredContent).toMatchObject({
      autonomy: WORKSPACE_AUTONOMY,
      waitsForApproval: true,
      draft: { id: draftId, status: "needs_approval", version: 2, body: REPLY, approval: null },
    });
    const repository = database().forWorkspace(t.workspaceId);
    expect(
      await repository.select(draftApprovals, { where: eq(draftApprovals.draftId, draftId) }),
    ).toEqual([]);
    const events = await repository.select(outboxEvents);
    expect(events.map((event) => event.type)).not.toContain("draft.approved");
    const [row] = await repository.select(drafts, { where: eq(drafts.id, draftId) });
    expect(row?.status).toBe("needs_approval");
  });

  it("AC-F049-3 no tool approves, undoes, discards or sends; a stale version is a conflict to read again", async () => {
    const t = await mcpTeam(api);
    const names = OUTREACH_TOOLS.map((tool) => tool.name);
    for (const name of names) expect(name).not.toMatch(/approve|undo|send|discard|schedule|launch/);
    const member = await agentToken(api, t.member);
    const call = await rpc(api, member, "tools/call", { name: "approve_draft", arguments: {} });
    const body = await call.json<RpcAnswer>();
    expect(body.error ?? body.result?.isError).toBeTruthy();

    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { draftId } = await waitingDraftIn(t.workspaceId, mailbox.id);
    const stale = await callTool(api, member, "rewrite_draft", {
      workspaceId: t.buildBaseId,
      draftId,
      version: 7,
      instruction: "Shorter, please.",
    });
    expect(await errorCode(stale)).toBe("conflict");
  });
});
