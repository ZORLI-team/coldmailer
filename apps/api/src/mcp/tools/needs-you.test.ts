// CR-159: show_needs_you and its card over the MCP endpoint: the tool names
// a ui:// page the server serves, its answer lists what waits with the
// screen for each, and a part the person cannot read is named instead of
// passing for "all clear". Against the fake BuildBase; fake values only,
// nothing is sent.
import { MCP_TOOLS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { mailboxOf } from "../../features/inbox/fixtures/inbox.ts";
import { consume, labelled, storedThread } from "../../features/inbox/fixtures/threads.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { AgentToolError } from "../../platform/buildbase/index.ts";
import { CARD_MIME_TYPE, NEEDS_YOU_URI } from "../cards/index.ts";
import { agentToken, mcpTeam, rpc } from "../fixtures/mcp.ts";
import { answered, APP, outreachTeam } from "../fixtures/outreach.ts";
import { agentToolsOf } from "./index.ts";
import { showNeedsYouTool } from "./needs-you.ts";

const api = useWebhooksApi();
const NOW = Date.now();

interface Item {
  kind: string;
  count: number;
  title: string;
  detail: string | null;
  app_url: string;
}

describe("the card's page", () => {
  it("CR-159 the tool names its card, and the server lists and serves it as an MCP Apps page", async () => {
    const t = await outreachTeam(api);
    const listed = await (
      await rpc(api, t.memberToken, "tools/list")
    ).json<{ result: { tools: { name: string; _meta?: unknown }[] } }>();
    const tool = listed.result.tools.find(({ name }) => name === "show_needs_you");
    expect(tool?._meta).toMatchObject({ ui: { resourceUri: NEEDS_YOU_URI } });
    expect(agentToolsOf(api.app).length).toBeLessThanOrEqual(MCP_TOOLS_MAX);

    const resources = await (
      await rpc(api, t.memberToken, "resources/list")
    ).json<{ result: { resources: { uri: string; mimeType: string }[] } }>();
    expect(resources.result.resources).toMatchObject([
      { uri: NEEDS_YOU_URI, mimeType: CARD_MIME_TYPE },
    ]);
    const read = await (
      await rpc(api, t.memberToken, "resources/read", { uri: NEEDS_YOU_URI })
    ).json<{ result: { contents: { uri: string; mimeType: string; text: string }[] } }>();
    const [page] = read.result.contents;
    expect(page).toMatchObject({ uri: NEEDS_YOU_URI, mimeType: CARD_MIME_TYPE });
    expect(page?.text).toMatch(/^<!doctype html>/);
    // Self-contained: hosts block every outside address by default.
    expect(page?.text).not.toMatch(/\ssrc=|<link|@import|url\(|fetch\(/);
  });

  it("CR-159 the page is served only to a signed-in agent", async () => {
    expect((await rpc(api, null, "resources/read", { uri: NEEDS_YOU_URI })).status).toBe(401);
  });
});

describe("show_needs_you", () => {
  it("CR-159 a new workspace: all clear, though a member may not approve shared drafts", async () => {
    const t = await outreachTeam(api);
    for (const token of [t.ownerToken, t.memberToken])
      expect(await answered(api, token, "show_needs_you", {})).toMatchObject({
        items: [],
        allClear: true,
        unavailable: [],
        app_url: `${APP}/`,
      });
  });

  it("CR-159 one conversation that needs a reply: its subject, and a link that opens it", async () => {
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
    const answer = await answered(api, await agentToken(api, t.member), "show_needs_you", {
      workspaceId: t.buildBaseId,
    });
    expect(answer["items"]).toEqual([
      {
        kind: "threads_needing_reply",
        count: 1,
        more: false,
        title: "1 conversation needs a reply",
        detail: "Invoices in QuickBooks",
        action: "Reply",
        app_url: `${APP}/inbox?thread=${thread.threadId}`,
      },
    ]);
    expect(answer["allClear"]).toBe(false);
    // A colleague does not see another person's private mailbox.
    const colleague = await answered(api, await agentToken(api, t.colleague), "show_needs_you", {
      workspaceId: t.buildBaseId,
    });
    expect(colleague["items"]).toEqual([]);
  });
});

type Answers = Record<string, Record<string, unknown> | AgentToolError>;

/** The tool's answer when the API's routes answer `answers`. */
async function shown(answers: Answers) {
  const empty = { items: [], next: null, nextCursor: null, counts: { needs_reply: 0 } };
  const dispatch = (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const answer = answers[pathname] ?? empty;
    return Promise.resolve(
      answer instanceof AgentToolError
        ? Response.json(
            { error: { code: "test.refused", message: "Refused." } },
            { status: answer.status ?? 500 },
          )
        : Response.json(answer),
    );
  };
  const result = (await showNeedsYouTool.execute({ workspaceId: "0123456789abcdef01234567" }, {
    auth: { sessionId: "fake-session", userId: "fake-user" },
    custom: { dispatch, origin: "https://api.example.com", correlationId: "cor_x", appOrigin: APP },
  } as unknown as Parameters<typeof showNeedsYouTool.execute>[1])) as {
    structuredContent: { items: Item[]; allClear: boolean; unavailable: string[] };
  };
  return result.structuredContent;
}

const refused = (status: number) => new AgentToolError("Refused.", { code: "forbidden", status });

describe("what the card lists", () => {
  it("CR-224 a task that waits for a person is never all clear, nor are tasks that cannot be read", async () => {
    const waiting = await shown({ "/v1/tasks/summary": { needsYou: 1 } });
    expect(waiting).toMatchObject({
      allClear: false,
      items: [{ kind: "tasks_needing_you", count: 1, title: "1 task needs you" }],
    });
    expect(await shown({ "/v1/tasks/summary": refused(403) })).toMatchObject({
      allClear: false,
      unavailable: ["tasks"],
    });
  });

  it("CR-159 what stops sending first, then approvals, replies and reviews, naming the first few", async () => {
    const answer = await shown({
      "/v1/mailboxes": {
        items: [
          { address: "sam@tryacme.example", status: "reconnect_needed" },
          { address: "ana@tryacme.example", status: "connected" },
        ],
      },
      "/v1/domains": { items: [{ domain: "tryacme.example", status: "failing" }] },
      "/v1/drafts/waiting": {
        items: [{ threadId: "thr_1" }, { threadId: "thr_2" }],
        next: null,
        nextCursor: null,
      },
      "/v1/threads/counts": { counts: { needs_reply: 4 } },
      "/v1/threads": {
        items: [{ id: "thr_1", subject: "Pricing" }, { subject: " " }],
        next: null,
        nextCursor: null,
      },
      "/v1/review": {
        items: ["Copperleaf", "Brightside", "Oakline"].map((companyName) => ({ companyName })),
        next: 50,
        nextCursor: "c2",
      },
      "/v1/tasks/summary": { needsYou: 2, inProgress: 1, waiting: 0, done: 5 },
    });
    expect(answer.items.map(({ title, detail, app_url }) => [title, detail, app_url])).toEqual([
      ["1 mailbox is signed out", "sam@tryacme.example", `${APP}/mailboxes`],
      [
        "1 sending domain fails its checks",
        "tryacme.example",
        `${APP}/mailboxes/domains#records-to-fix`,
      ],
      ["2 drafts to approve", "In shared mailboxes", `${APP}/inbox?view=team`],
      ["4 conversations need a reply", "Pricing and 3 more", `${APP}/inbox`],
      ["3+ first emails to review", "Copperleaf, Brightside and 1+ more", `${APP}/review`],
      ["2 tasks need you", "Results to approve, or work that is stuck", `${APP}/tasks`],
    ]);
  });

  it("CR-159 a part that cannot be read is named, and never passes for all clear", async () => {
    const answer = await shown({
      "/v1/review": refused(403),
      "/v1/drafts/waiting": refused(503),
    });
    expect(answer).toMatchObject({
      items: [],
      allClear: false,
      unavailable: ["drafts", "review"],
    });
  });
});
