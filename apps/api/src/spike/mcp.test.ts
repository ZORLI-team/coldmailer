import { mintAgentToken } from "@buildbase/sdk/mcp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { spikeApp } from "./index.ts";
import { API_ORIGIN, setupFakeBuildBase } from "./fixtures/fake-buildbase.ts";
import { SPIKE_MCP_PATH } from "./mcp.ts";

// T-008 unmounted the spike from the Worker; its tests drive the spike app directly.
const app = spikeApp();

afterEach(() => {
  vi.unstubAllGlobals();
});

const ENDPOINT = `${API_ORIGIN}${SPIKE_MCP_PATH}`;

type Setup = ReturnType<typeof setupFakeBuildBase>;

/** An agent access token as the mint route would issue it after consent (T-063). */
async function agentToken(setup: Setup, secret = setup.env.AGENT_TOKEN_SECRET) {
  const { token } = await mintAgentToken({
    claims: {
      id: setup.owner._id,
      email: setup.owner.email,
      sessionId: setup.fake.signIn(setup.owner._id),
      resource: [ENDPOINT],
      grantType: "authorization_code",
    },
    secret,
  });
  return token;
}

function rpc(env: unknown, method: string, params: unknown, token?: string) {
  return app.request(
    ENDPOINT,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    },
    env,
  );
}

interface RpcAnswer {
  result?: {
    tools?: { name: string; annotations?: Record<string, boolean> }[];
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  error?: unknown;
}

async function answer(response: Response): Promise<RpcAnswer> {
  expect(response.status).toBe(200);
  const body: RpcAnswer = await response.json();
  return body;
}

describe("T-004 spike: MCP on the API Worker", () => {
  it("AC-F049-1 (spike) createMcpHandler().fetch answers tools/list with the hello tool for an agent-stack token", async () => {
    const setup = setupFakeBuildBase();
    const body = await answer(await rpc(setup.env, "tools/list", {}, await agentToken(setup)));

    const names = (body.result?.tools ?? []).map((tool) => tool.name).sort();
    expect(names).toEqual(["get_user_profile", "hello"]);
    const hello = body.result?.tools?.find((tool) => tool.name === "hello");
    expect(hello?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("AC-F049-1 (spike) runs the hello tool", async () => {
    const setup = setupFakeBuildBase();
    const body = await answer(
      await rpc(
        setup.env,
        "tools/call",
        { name: "hello", arguments: { name: "Olive" } },
        await agentToken(setup),
      ),
    );
    expect(body.result?.isError).not.toBe(true);
    expect(body.result?.structuredContent).toEqual({ greeting: "Hello, Olive" });
  });

  it("AC-F049-1 (spike) a built-in tool runs the SDK's BuildBase client in workerd under the granting person's session", async () => {
    const setup = setupFakeBuildBase();
    const token = await agentToken(setup);
    const body = await answer(
      await rpc(setup.env, "tools/call", { name: "get_user_profile", arguments: {} }, token),
    );

    expect(body.result?.isError).not.toBe(true);
    expect(body.result?.structuredContent).toMatchObject({
      _id: setup.owner._id,
      email: "owner@example.com",
    });
    const sessionId = [...setup.fake.state.sessions.values()].find(
      (s) => s.userId === setup.owner._id,
    )?.sessionId;
    expect(setup.fake.requestsTo("/profile").map((r) => r.sessionId)).toEqual([sessionId]);
  });

  it("AC-F049-1 (spike) answers 401 with the RFC 9728 challenge without a token, and serves the protected-resource metadata", async () => {
    const setup = setupFakeBuildBase();
    const response = await rpc(setup.env, "tools/list", {});
    expect(response.status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    const metadataUrl = `${API_ORIGIN}/.well-known/oauth-protected-resource${SPIKE_MCP_PATH}`;
    expect(challenge).toContain(`resource_metadata="${metadataUrl}"`);

    const metadata = await app.request(metadataUrl, {}, setup.env);
    expect(metadata.status).toBe(200);
    expect(await metadata.json()).toMatchObject({ resource: ENDPOINT });
  });

  it("AC-F049-1 (spike) refuses a token signed with another secret", async () => {
    const setup = setupFakeBuildBase();
    const forged = await agentToken(setup, "another-secret-that-is-not-ours");
    expect((await rpc(setup.env, "tools/list", {}, forged)).status).toBe(401);
  });
});
