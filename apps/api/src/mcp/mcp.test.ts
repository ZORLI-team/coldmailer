// T-063: the MCP endpoint end to end in the Workers pool with an MCP client
// harness: agent sign-in through BuildBase (the fake) and the API's own
// tokens (AC-F049-1), the tools an agent gets (AC-F049-2), and the
// per-person rate limit (AC-F049-4). Fake values only.
import { MCP_RATE_LIMIT_PERIOD_SECONDS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import {
  agentToken,
  countingLimiter,
  ENDPOINT,
  mcpTeam,
  METADATA_URL,
  requestToken,
  rpc,
  type RpcAnswer,
} from "./fixtures/mcp.ts";
import { INSTRUCTIONS, TASK_INSTRUCTIONS } from "./instructions.ts";
import { SETUP, STEPS } from "./skills/research-companies.ts";
import { agentToolsOf, TASK_WORK_TOOLS } from "./tools/index.ts";

const api = useWebhooksApi();

async function answer(response: Response): Promise<RpcAnswer> {
  expect(response.status).toBe(200);
  return response.json<RpcAnswer>();
}

async function toolNames(token: string): Promise<string[]> {
  const body = await answer(await rpc(api, token, "tools/list"));
  return (body.result?.tools ?? []).map((tool) => tool.name).sort();
}

describe("agent sign-in", () => {
  it("AC-F049-1 BuildBase's token request mints a token the MCP endpoint accepts, acting as the granting person", async () => {
    const t = await mcpTeam(api);
    const response = await requestToken(api, t.member);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const minted = await response.json<{ success: boolean; token: string; expiresIn: number }>();
    expect(minted.success).toBe(true);
    expect(minted.expiresIn).toBeGreaterThan(0);
    // The token is the API's own JWT; the person's BuildBase session inside it is encrypted.
    const [, payload = ""] = minted.token.split(".");
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as object;
    expect(claims).toMatchObject({ aud: ENDPOINT });
    const sessions = [...api.fake.state.sessions.values()].filter((s) => s.userId === t.member._id);
    for (const session of sessions) expect(minted.token).not.toContain(session.sessionId);

    const profile = await answer(
      await rpc(api, minted.token, "tools/call", { name: "get_user_profile", arguments: {} }),
    );
    expect(profile.result?.isError).not.toBe(true);
    expect(profile.result?.structuredContent).toMatchObject({ _id: t.member._id });
  });

  it("AC-F049-1 a refresh mints a new token the same way, with the grant's new session", async () => {
    const t = await mcpTeam(api);
    const first = await agentToken(api, t.member);
    const refreshed = await agentToken(api, t.member, { grantType: "refresh_token" });
    expect(refreshed).not.toBe(first);
    expect(await toolNames(refreshed)).toEqual(await toolNames(first));
  });

  it("AC-F049-1 refuses a token request BuildBase did not sign", async () => {
    const t = await mcpTeam(api);
    const forged = await requestToken(api, t.member, { clientSecret: "not-the-client-secret" });
    expect(forged.status).toBe(401);
    expect(await forged.json()).toMatchObject({ success: false, token: "" });
    const unsigned = await api.app.request(
      "https://api.example.com/v1/mcp/token",
      { method: "POST" },
      api.workerEnv,
    );
    expect(unsigned.status).toBe(401);
  });

  it("AC-F049-1 answers 401 with the RFC 9728 challenge, and the metadata names BuildBase as the authorization server", async () => {
    const response = await rpc(api, null, "tools/list");
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      `resource_metadata="${METADATA_URL}"`,
    );
    const metadata = await api.app.request(METADATA_URL, {}, api.workerEnv);
    expect(metadata.status).toBe(200);
    const document = await metadata.json<{ resource: string; authorization_servers: string[] }>();
    expect(document.resource).toBe(ENDPOINT);
    expect(document.authorization_servers.join(" ")).toContain(api.fake.config.orgId);
  });

  it("AC-F049-1 refuses an altered token, and a token minted for another resource", async () => {
    const t = await mcpTeam(api);
    const token = await agentToken(api, t.member);
    const altered = `${token.slice(0, -2)}${token.endsWith("AA") ? "BB" : "AA"}`;
    expect((await rpc(api, altered, "tools/list")).status).toBe(401);
    const elsewhere = await agentToken(api, t.member, {
      resource: "https://elsewhere.example.com/mcp",
    });
    expect((await rpc(api, elsewhere, "tools/list")).status).toBe(401);
  });
});

describe("the tools an agent gets", () => {
  it("CR-189 an agent that only does tasks may ask for a short list", async () => {
    const t = await mcpTeam(api);
    const token = await agentToken(api, t.member);
    const body = await answer(await rpc(api, token, "tools/list", {}, { query: "?tools=tasks" }));
    const names = (body.result?.tools ?? []).map(({ name }) => name).toSorted();
    expect(names).toEqual([...TASK_WORK_TOOLS, "list_workspaces"].toSorted());
  });

  it("CR-224 what the server and the research guide tell an agent names only tools in its list", () => {
    // `app_url` is a field of every answer.
    const all = new Set(["app_url", ...agentToolsOf(api.app).map((tool) => tool.name)]);
    const namedIn = (text: string) =>
      [...text.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)].map(([name]) => name);
    expect(namedIn(INSTRUCTIONS).filter((name) => !all.has(name))).toEqual([]);
    expect(namedIn(TASK_INSTRUCTIONS).filter((name) => !TASK_WORK_TOOLS.has(name))).toEqual([]);
    const guide = [...STEPS, SETUP].flatMap(namedIn);
    expect(guide.length).toBeGreaterThan(0);
    expect(guide.filter((name) => !TASK_WORK_TOOLS.has(name))).toEqual([]);
  });

  it("AC-F049-2 CR-122 lists the API's tools (hand-written and route tools) and only BuildBase's read-only built-ins", async () => {
    const t = await mcpTeam(api);
    const body = await answer(await rpc(api, await agentToken(api, t.member), "tools/list"));
    const tools = body.result?.tools ?? [];
    const outreach = agentToolsOf(api.app).map((tool) => tool.name);
    expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(outreach));
    const builtIns = tools.filter((tool) => !outreach.includes(tool.name));
    expect(builtIns.length).toBeGreaterThan(0);
    expect(builtIns.map((tool) => tool.name)).toContain("list_workspaces");
    for (const tool of builtIns) expect(tool.annotations?.["readOnlyHint"], tool.name).toBe(true);
    // T-089, CR-122, CR-125: archiving a campaign, removing a sending or tracking domain and
    // discarding a reply draft end something for good; so does removing a company's commitment,
    // note or relationship (CR-124).
    const destructive = [
      "archive_campaign",
      // CR-224: removing an answer, stopping a person's sequence, and an unsubscribe.
      "manage_offer_answers",
      "set_thread_intent",
      "stop_sequence_contact",
      "manage_account_memory",
      "remove_domain",
      "manage_tracking_domain",
      "withdraw_reply_draft",
      // CR-164: one person's address is never emailed again, for good.
      "never_email_person",
      // CR-180: a site signal removed cannot be brought back.
      "manage_site_signals",
    ];
    for (const tool of tools.filter((tool) => outreach.includes(tool.name)))
      expect(tool.annotations?.["destructiveHint"], tool.name).toBe(
        destructive.includes(tool.name),
      );
  });

  it("AC-F049-2 the server card and discovery documents are served next to the endpoint", async () => {
    const card = await api.app.request(`${ENDPOINT}/server-card`, {}, api.workerEnv);
    expect(card.status).toBe(200);
    expect(JSON.stringify(await card.json())).toContain(ENDPOINT);
  });
});

describe("rate limiting", () => {
  it("AC-F049-4 limits each person's requests with the rate limiting binding, answering 429 with Retry-After", async () => {
    const t = await mcpTeam(api);
    const limiter = countingLimiter(2);
    const env = { ...api.workerEnv, MCP_RATE_LIMITER: limiter };
    const member = await agentToken(api, t.member);
    // Two agents of one person share one budget.
    const second = await agentToken(api, t.member);
    expect((await rpc(api, member, "tools/list", {}, { env })).status).toBe(200);
    expect((await rpc(api, second, "tools/list", {}, { env })).status).toBe(200);
    const limited = await rpc(api, member, "tools/list", {}, { env });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe(String(MCP_RATE_LIMIT_PERIOD_SECONDS));
    // Another person has their own.
    const colleague = await agentToken(api, t.colleague);
    expect((await rpc(api, colleague, "tools/list", {}, { env })).status).toBe(200);
    expect(new Set(limiter.keys)).toEqual(
      new Set([`user:${t.member._id}`, `user:${t.colleague._id}`]),
    );
  });

  it("AC-F049-4 checks the token before counting, and refuses everything without the binding", async () => {
    const t = await mcpTeam(api);
    const limiter = countingLimiter(1);
    const env = { ...api.workerEnv, MCP_RATE_LIMITER: limiter };
    expect((await rpc(api, null, "tools/list", {}, { env })).status).toBe(401);
    expect(limiter.keys).toEqual([]);
    const token = await agentToken(api, t.member);
    const unbound = { ...api.workerEnv, MCP_RATE_LIMITER: undefined };
    expect((await rpc(api, token, "tools/list", {}, { env: unbound })).status).toBe(429);
  });
});
