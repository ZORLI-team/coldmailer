// CR-139: reply text an agent writes over MCP is stored as the agent's, not
// as the person's edit, and gets drafting's code checks: a link the context
// does not allow leaves the draft needing the person's input.
import { draftVersions, drafts, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { AGENT_TEXT, AGENT_WRITER } from "../features/approval/written.ts";
import { database, mailboxOf } from "../features/inbox/fixtures/inbox.ts";
import { consume, labelled, storedThread } from "../features/inbox/fixtures/threads.ts";
import { useWebhooksApi } from "../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { agentToken, callTool, mcpTeam } from "./fixtures/mcp.ts";

const api = useWebhooksApi();

const NOW = Date.now();
const CLEAN = "Hi Priya,\n\nYes, it works with QuickBooks Online. Would Tuesday suit you?";
const LINKED = "Hi Priya,\n\nIt does. Sign up here: https://unknown.example/offer";

/** A thread with the prospect's labelled question, and the member's agent. */
async function replied() {
  const t = await mcpTeam(api);
  const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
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
  await consume([...thread.matched]);
  await labelled(t.workspaceId, thread, { intent: "question", status: "completed" });
  const agent = await agentToken(api, t.member);
  const repository = database().forWorkspace(t.workspaceId);
  const call = async (name: string, args: Record<string, unknown>) => {
    const answer = await callTool(api, agent, name, { workspaceId: t.buildBaseId, ...args });
    expect(answer.isError).not.toBe(true);
    const draft = answer.structuredContent?.["draft"] as { id: string; version: number };
    const [row] = await repository.select(drafts, { where: eq(drafts.id, draft.id) });
    const versions = await repository.select(draftVersions, {
      where: eq(draftVersions.draftId, draft.id),
    });
    return { draft: row, version: versions.find((each) => each.version === draft.version) };
  };
  return { threadId: thread.threadId, call };
}

describe("text an agent writes", () => {
  it("CR-139 is stored as the agent's, and waits for approval when its checks pass", async () => {
    const { threadId, call } = await replied();
    const { draft, version } = await call("create_reply_draft", { threadId, body: CLEAN });
    expect(draft).toMatchObject({ status: "needs_approval", failedChecks: [] });
    expect(version).toMatchObject({
      status: "passed",
      provider: AGENT_WRITER,
      model: AGENT_WRITER,
      promptVersion: AGENT_TEXT,
    });
  });

  it("CR-139 with a link the context does not allow, needs the person's input instead", async () => {
    const { threadId, call } = await replied();
    const created = await call("create_reply_draft", { threadId, body: LINKED });
    expect(created.draft).toMatchObject({
      status: "needs_input",
      statusReason: "check_failed",
      failedChecks: ["link_not_allowed"],
    });
    expect(created.version).toMatchObject({ status: "failed", failedChecks: ["link_not_allowed"] });

    const fixed = await call("queue_reply_for_approval", {
      draftId: created.draft?.id,
      version: 1,
      body: CLEAN,
    });
    expect(fixed.draft).toMatchObject({ status: "needs_approval", version: 2, failedChecks: [] });
    expect(fixed.version).toMatchObject({ status: "passed", provider: AGENT_WRITER });
  });
});
