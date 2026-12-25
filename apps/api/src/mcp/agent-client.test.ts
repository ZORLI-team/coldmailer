// CR-111: the BuildBase auth client agents sign in with (type "OAuth 2.0
// provider", its own id and secret) and the agent profile URL, end to end on
// local D1 with first-run setup done against the fake BuildBase and real
// sign-in and guards. BuildBase's token requests are verified with the agent
// client's secret when one is saved, else the sign-in client's; `GET
// /v1/mcp/me` answers the person behind an access token. Fake values only.
import { afterEach, describe, expect, it, vi } from "vitest";
import { MS_PER_SECOND } from "@ce/core/time";
import { workerSecretsOf } from "../config/index.ts";
import { API_ORIGIN, errorOf } from "../http/fixtures/http.ts";
import {
  fromApp,
  instanceState,
  useDeploymentApi,
} from "../http/routes/deployment/fixtures/deployment-api.ts";
import {
  agentToken,
  ENDPOINT,
  mcpTeam,
  METADATA_URL,
  platformJwt,
  requestToken,
  rpc,
} from "./fixtures/mcp.ts";
import { agentTokenSecret } from "./secret.ts";

const api = useDeploymentApi();
const AGENT_ID = "fake-mcp-agent-client";
const AGENT_SECRET = "fake-agent-client-secret-for-tests-7c21";
const PROFILE_URL = `${API_ORIGIN}/v1/mcp/me`;
const REVOKE_URL = `${API_ORIGIN}/v1/mcp/revoke`;
const AN_HOUR_SECONDS = 3600;

function saveAgentClient(session: string, body: Record<string, string>) {
  return api.call(
    "/v1/deployment/agent-client",
    session,
    fromApp({
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function removeAgentClient(session: string) {
  return api.call("/v1/deployment/agent-client", session, fromApp({ method: "DELETE" }));
}

function profile(token: string | null) {
  const headers = new Headers();
  if (token !== null) headers.set("Authorization", `Bearer ${token}`);
  return api.app.request(PROFILE_URL, { headers }, api.workerEnv);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the agent client (CR-111)", () => {
  it("CR-111 an instance admin saves the agent client; its secret is only ever answered masked", async () => {
    const { admin, member } = await api.sessions();
    expect((await saveAgentClient(member, { clientId: AGENT_ID })).status).toBe(403);
    const missing = await saveAgentClient(admin, { clientId: AGENT_ID });
    expect(missing.status).toBe(422);
    expect(await errorOf(missing)).toMatchObject({
      code: "setup.secret_missing",
      details: { fields: ["clientSecret"] },
    });

    const saved = await saveAgentClient(admin, { clientId: AGENT_ID, clientSecret: AGENT_SECRET });
    expect(saved.status).toBe(200);
    const text = await saved.text();
    expect(text).not.toContain(AGENT_SECRET);
    const body = JSON.parse(text) as { agentClient: { clientId: string; clientSecret: string } };
    expect(body.agentClient.clientId).toBe(AGENT_ID);
    expect(body.agentClient.clientSecret).toContain(AGENT_SECRET.slice(-4));

    // The secret left out keeps the saved one; the id may change.
    const renamed = await saveAgentClient(admin, { clientId: `${AGENT_ID}-2` });
    expect(renamed.status).toBe(200);
    expect(await renamed.json()).toMatchObject({
      agentClient: { clientId: `${AGENT_ID}-2`, clientSecret: body.agentClient.clientSecret },
    });
    expect(await api.check(admin, "mcp")).toMatchObject({
      status: "pass",
      details: { agentClientId: `${AGENT_ID}-2` },
    });

    const removed = await removeAgentClient(admin);
    expect(removed.status).toBe(200);
    expect(await removed.json()).toMatchObject({
      agentClient: { clientId: null, clientSecret: null },
    });
    expect(await api.check(admin, "mcp")).toMatchObject({
      status: "off",
      problem: { code: "mcp.agent_client_not_configured" },
    });
  });

  it("CR-111 a token request signed with the agent client's secret mints; an unknown secret is refused", async () => {
    const { admin } = await api.sessions();
    const t = await mcpTeam(api);
    expect(
      (await saveAgentClient(admin, { clientId: AGENT_ID, clientSecret: AGENT_SECRET })).status,
    ).toBe(200);
    const asAgent = { clientSecret: AGENT_SECRET, clientId: AGENT_ID, ensureClient: false };

    const minted = await agentToken(api, t.member, asAgent);
    expect((await rpc(api, minted, "tools/list")).status).toBe(200);
    const refresh = await requestToken(api, t.member, { ...asAgent, grantType: "refresh_token" });
    expect(refresh.status).toBe(200);
    const unnamed = await requestToken(api, t.member, { ...asAgent, clientId: null });
    expect(unnamed.status).toBe(200);

    const unknown = await requestToken(api, t.member, {
      ...asAgent,
      clientSecret: "not-any-client-secret",
    });
    expect(unknown.status).toBe(401);
    expect(await unknown.json()).toMatchObject({ success: false, token: "" });
  });

  it("CR-111 MCP never uses the web sign-in client: its secret and its client id are refused", async () => {
    const { admin } = await api.sessions();
    const t = await mcpTeam(api);
    expect(
      (await saveAgentClient(admin, { clientId: AGENT_ID, clientSecret: AGENT_SECRET })).status,
    ).toBe(200);
    const web = { clientSecret: api.fake.config.clientSecret, ensureClient: false };
    expect((await requestToken(api, t.member, { ...web, clientId: null })).status).toBe(401);
    const named = await requestToken(api, t.member, {
      ...web,
      clientId: api.credentials().clientId,
    });
    expect(named.status).toBe(401);
    expect(await errorOf(named)).toMatchObject({ code: "mcp.web_client_refused" });
    // Naming the web client is refused even with the agent client's signature.
    const crossed = await requestToken(api, t.member, {
      clientSecret: AGENT_SECRET,
      clientId: null,
      query: `?clientId=${api.credentials().clientId}`,
      ensureClient: false,
    });
    expect(crossed.status).toBe(401);
  });

  it("CR-111 without an agent client, token requests are refused as not configured", async () => {
    const t = await mcpTeam(api);
    for (const clientSecret of [api.fake.config.clientSecret, AGENT_SECRET]) {
      const refused = await requestToken(api, t.member, { clientSecret, ensureClient: false });
      expect(refused.status).toBe(503);
      expect(await errorOf(refused)).toMatchObject({ code: "mcp.agent_client_not_configured" });
    }
    const { admin } = await api.sessions();
    await saveAgentClient(admin, { clientId: AGENT_ID, clientSecret: AGENT_SECRET });
    expect((await removeAgentClient(admin)).status).toBe(200);
    const removed = await requestToken(api, t.member, {
      clientSecret: AGENT_SECRET,
      ensureClient: false,
    });
    expect(removed.status).toBe(503);
  });
});

describe("POST /v1/mcp/revoke (CR-111)", () => {
  async function revokeRequest(secret: string) {
    const now = Math.floor(Date.now() / MS_PER_SECOND);
    const jwt = await platformJwt(
      {
        userId: "fake-user-1",
        clientId: AGENT_ID,
        reason: "consent_revoked",
        iat: now,
        exp: now + AN_HOUR_SECONDS,
      },
      secret,
    );
    return api.app.request(
      REVOKE_URL,
      { method: "POST", headers: { Authorization: `Bearer ${jwt}` } },
      api.workerEnv,
    );
  }

  it("CR-111 records a revocation BuildBase signed with the agent client's secret, and refuses any other", async () => {
    const { admin } = await api.sessions();
    expect((await revokeRequest(AGENT_SECRET)).status).toBe(503);
    expect(
      (await saveAgentClient(admin, { clientId: AGENT_ID, clientSecret: AGENT_SECRET })).status,
    ).toBe(200);
    const before = (await instanceState()).audit;
    const refused = await revokeRequest(api.fake.config.clientSecret);
    expect(refused.status).toBe(401);
    expect((await instanceState()).audit).toBe(before);
    const unsigned = await api.app.request(REVOKE_URL, { method: "POST" }, api.workerEnv);
    expect(unsigned.status).toBe(401);

    const revoked = await revokeRequest(AGENT_SECRET);
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toMatchObject({ success: true });
    expect((await instanceState()).audit).toBe(before + 1);
  });
});

describe("GET /v1/mcp/me (CR-111)", () => {
  it("CR-111 answers the person behind a valid access token, never the session", async () => {
    const t = await mcpTeam(api);
    const lines: string[] = [];
    for (const level of ["debug", "info", "warn", "error", "log"] as const)
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    const token = await agentToken(api, t.member);
    const response = await profile(token);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    const body = JSON.parse(text) as Record<string, unknown>;
    expect(body).toMatchObject({
      sub: t.member._id,
      userId: t.member._id,
      email: t.member.email,
      workspaceId: null,
      scopes: [],
    });
    expect(body["expiresAt"]).toBeGreaterThan(Date.now() / MS_PER_SECOND);
    expect(Object.keys(body).sort()).toEqual(
      ["email", "expiresAt", "name", "scopes", "sub", "userId", "workspaceId"].sort(),
    );
    const sessions = [...api.fake.state.sessions.values()].filter((s) => s.userId === t.member._id);
    expect(sessions.length).toBeGreaterThan(0);
    for (const session of sessions) {
      expect(text).not.toContain(session.sessionId);
      for (const line of lines) expect(line).not.toContain(session.sessionId);
    }
  });

  it("CR-111 refuses a missing, altered, expired or misdirected token with the RFC 9728 challenge", async () => {
    const t = await mcpTeam(api);
    const token = await agentToken(api, t.member);
    const altered = `${token.slice(0, -2)}${token.endsWith("AA") ? "BB" : "AA"}`;
    const elsewhere = await agentToken(api, t.member, {
      resource: "https://elsewhere.example.com/mcp",
    });
    const now = Math.floor(Date.now() / MS_PER_SECOND);
    const secret = await agentTokenSecret(workerSecretsOf(api.workerEnv).MASTER_KEY);
    const expired = await platformJwt(
      {
        sub: t.member._id,
        aud: ENDPOINT,
        iat: now - 2 * AN_HOUR_SECONDS,
        exp: now - AN_HOUR_SECONDS,
      },
      secret,
    );
    for (const refused of [null, altered, elsewhere, expired, "not-a-token"]) {
      const response = await profile(refused);
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("www-authenticate")).toContain(
        `resource_metadata="${METADATA_URL}"`,
      );
    }
  });

  it("CR-111 refuses a token whose BuildBase session has ended", async () => {
    const t = await mcpTeam(api);
    const token = await agentToken(api, t.member);
    for (const session of api.fake.state.sessions.values())
      if (session.userId === t.member._id) api.fake.revokeSession(session.sessionId);
    expect((await profile(token)).status).toBe(401);
  });
});
