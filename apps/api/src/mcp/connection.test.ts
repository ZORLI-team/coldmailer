// T-088: whether agents can connect, on a set-up instance with the fake
// BuildBase: `GET /v1/mcp/connection` tells a person the MCP URL and that
// agent sign-in is ready, and the deployment screen's `mcp` check asks the
// API's own server card and protected-resource metadata, changing nothing.
// Fake values only.
import { describe, expect, it } from "vitest";
import { API_ORIGIN } from "../http/fixtures/http.ts";
import {
  instanceState,
  useDeploymentApi,
} from "../http/routes/deployment/fixtures/deployment-api.ts";
import { ENDPOINT, ensureAgentClient, mcpTeam } from "./fixtures/mcp.ts";

const api = useDeploymentApi();

interface ConnectionJson {
  endpoint: string;
  ready: boolean;
  problem: { code: string; message: string } | null;
}

describe("GET /v1/mcp/connection", () => {
  it("CR-111 agent sign-in is not ready until a BuildBase agent client is saved", async () => {
    const t = await mcpTeam(api);
    const session = (await api.signIn(t.member)).sessionId;
    const response = await api.call("/v1/mcp/connection", session, { workspace: t.buildBaseId });
    expect(await response.json<ConnectionJson>()).toMatchObject({
      ready: false,
      problem: { code: "mcp.agent_client_not_configured" },
    });
  });

  it("T-088 tells a person the MCP URL and that agent sign-in is ready", async () => {
    const t = await mcpTeam(api);
    await ensureAgentClient(api);
    const session = (await api.signIn(t.member)).sessionId;
    const response = await api.call("/v1/mcp/connection", session, { workspace: t.buildBaseId });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json<ConnectionJson>()).toEqual({
      endpoint: `${API_ORIGIN}/mcp`,
      ready: true,
      problem: null,
    });
  });

  it("CL-SEC-01 T-088 needs a signed-in person who may see the workspace's resources", async () => {
    const t = await mcpTeam(api);
    expect((await api.call("/v1/mcp/connection", null, { workspace: t.buildBaseId })).status).toBe(
      401,
    );
    const reviewer = (await api.signIn(t.reviewer)).sessionId;
    const refused = await api.call("/v1/mcp/connection", reviewer, { workspace: t.buildBaseId });
    expect(refused.status).toBe(403);
  });
});

describe("the deployment screen's mcp check", () => {
  it("T-088 passes when the endpoint answers and its metadata names it and BuildBase, changing nothing", async () => {
    const { admin, member } = await api.sessions();
    await ensureAgentClient(api);
    const before = await instanceState();
    const result = await api.check(admin, "mcp");
    expect(result).toMatchObject({
      check: "mcp",
      status: "pass",
      details: { endpoint: ENDPOINT },
      problem: null,
    });
    expect(String(result.details["authorizationServer"])).toContain(api.fake.config.orgId);
    expect(await instanceState()).toEqual(before);
    const refused = await api.call("/v1/deployment/checks/mcp", member, { method: "POST" });
    expect(refused.status).toBe(403);
  });
});
