/**
 * The MCP endpoint's Workers test harness: the drafts API's harness (first-run
 * setup against the fake BuildBase, the real guards, workspaces provisioned
 * by signed webhooks), an MCP client that speaks JSON-RPC over one POST, and
 * BuildBase's side of agent sign-in (the agent client of CR-111 saved first): its signed request to the token route
 * after consent or on a refresh, with a fresh session for the grant, as the
 * platform sends it. Fake values only.
 */
import type { Id } from "@ce/core/ids";
import type { FakeUser } from "@ce/testing/buildbase";
import { seedWorkspace } from "@ce/testing/seed";
import { API_ORIGIN } from "../../http/fixtures/http.ts";
import type { WebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { database } from "../../features/inbox/fixtures/inbox.ts";
import { storedWorkspace } from "../../platform/provisioning/index.ts";
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";
import { MS_PER_SECOND } from "@ce/core/time";
import { saveAgentClient, savedAgentClient } from "../agent-client.ts";
import { MCP_PATH } from "../stack.ts";

export const ENDPOINT = `${API_ORIGIN}${MCP_PATH}`;
export const TOKEN_URL = `${API_ORIGIN}/v1/mcp/token`;
export const METADATA_URL = `${API_ORIGIN}/.well-known/oauth-protected-resource${MCP_PATH}`;

/** The BuildBase agent client (CR-111) BuildBase signs its token requests with. Fake values. */
export const AGENT_CLIENT = Object.freeze({
  clientId: "fake-agent-client-id",
  clientSecret: "fake-agent-client-secret-for-mcp-tests-4d9e",
});

/** Saves AGENT_CLIENT, as an instance admin would on Settings: deployment, unless one is saved. */
export async function ensureAgentClient(api: WebhooksApi): Promise<void> {
  const place = {
    env: api.workerEnv,
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  };
  try {
    await savedAgentClient(place);
  } catch {
    // None saved yet: save the fake one.
    await saveAgentClient(place, AGENT_CLIENT, "test");
  }
}
const GRANT_LIFETIME_SECONDS = 300;

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const text = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));

/** An HS256 JWT, as BuildBase signs its `applicationTokenUrl` requests with the client secret. */
export async function platformJwt(
  claims: Record<string, unknown>,
  secret: string,
): Promise<string> {
  const signed = `${text({ alg: "HS256", typ: "JWT" })}.${text(claims)}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signed));
  return `${signed}.${base64Url(new Uint8Array(signature))}`;
}

export interface GrantOptions {
  grantType?: "authorization_code" | "refresh_token";
  resource?: string;
  clientSecret?: string;
  /** The client the signed claims name; null leaves the claim out (CR-111). */
  clientId?: string | null;
  /** Appended to the token URL, as BuildBase names the client (`?clientId=`). */
  query?: string;
  /** False leaves the agent client as it is (by default AGENT_CLIENT is saved first). */
  ensureClient?: boolean;
}

/** BuildBase asking the API for `user`'s agent token; a new BuildBase session per grant. */
export async function requestToken(api: WebhooksApi, user: FakeUser, options: GrantOptions = {}) {
  if (options.ensureClient !== false) await ensureAgentClient(api);
  const now = Math.floor(Date.now() / MS_PER_SECOND);
  const jwt = await platformJwt(
    {
      id: user._id,
      email: user.email,
      sessionId: api.fake.signIn(user._id),
      resource: options.resource ?? ENDPOINT,
      grantType: options.grantType ?? "authorization_code",
      ...(options.clientId === null ? {} : { clientId: options.clientId ?? AGENT_CLIENT.clientId }),
      iat: now,
      exp: now + GRANT_LIFETIME_SECONDS,
    },
    options.clientSecret ?? AGENT_CLIENT.clientSecret,
  );
  return api.app.request(
    `${TOKEN_URL}${options.query ?? ""}`,
    { method: "POST", headers: { Authorization: `Bearer ${jwt}` } },
    api.workerEnv,
  );
}

/** `user`'s agent access token, as an MCP client holds it after consent. */
export async function agentToken(api: WebhooksApi, user: FakeUser, options: GrantOptions = {}) {
  const response = await requestToken(api, user, options);
  const body = await response.json<{ success: boolean; token: string }>();
  if (!body.success) throw new Error(`no token: ${response.status}`);
  return body.token;
}

export interface RpcAnswer {
  result?: {
    tools?: { name: string; annotations?: Record<string, boolean> }[];
    structuredContent?: Record<string, unknown>;
    content?: { type: string; text: string }[];
    isError?: boolean;
    _meta?: Record<string, unknown>;
  };
  error?: { code: number; message: string };
}

/** One JSON-RPC request to the MCP endpoint, as a stateless MCP client sends it. */
export function rpc(
  api: WebhooksApi,
  token: string | null,
  method: string,
  params: unknown = {},
  options: { query?: string; env?: object } = {},
): Promise<Response> {
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  });
  if (token !== null) headers.set("Authorization", `Bearer ${token}`);
  return Promise.resolve(
    api.app.request(
      `${ENDPOINT}${options.query ?? ""}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      },
      options.env ?? api.workerEnv,
    ),
  );
}

/** Calls `name` and answers the JSON-RPC result. */
export async function callTool(
  api: WebhooksApi,
  token: string,
  name: string,
  args: Record<string, unknown>,
): Promise<NonNullable<RpcAnswer["result"]>> {
  const response = await rpc(api, token, "tools/call", { name, arguments: args });
  const body = await response.json<RpcAnswer>();
  if (body.result === undefined) throw new Error(`tools/call ${name}: ${JSON.stringify(body)}`);
  return body.result;
}

/** A rate limiting binding that allows `allowed` requests per key and records the keys asked. */
export function countingLimiter(allowed: number): RateLimit & { keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    limit: ({ key }) => {
      keys.push(key);
      return Promise.resolve({ success: keys.filter((seen) => seen === key).length <= allowed });
    },
  };
}

const MEMBER = ["threads.read_shared", "threads.label", "resources.read", "drafts.approve"];
const KEYS = {
  admin: [...MEMBER, "ownership.manage", "drafts.approve_shared"],
  editor: MEMBER,
  viewer: ["threads.read_shared", "drafts.approve", "drafts.approve_shared"],
};

/** A workspace provisioned by a signed webhook, its members' roles holding docs/permissions.md's keys. */
export async function mcpTeam(api: WebhooksApi) {
  const tag = crypto.randomUUID();
  const seeded = seedWorkspace(api.fake, {
    name: `Agents ${tag}`,
    owner: { email: `owner-${tag}@example.com` },
    members: [
      { email: `member-${tag}@example.com`, role: "editor" },
      { email: `colleague-${tag}@example.com`, role: "editor" },
      { email: `reviewer-${tag}@example.com`, role: "viewer" },
    ],
    permissions: KEYS,
  });
  await api.send("workspace.created", { workspace: seeded.workspace });
  const stored = await storedWorkspace(database(), seeded.workspace._id);
  if (stored === null) throw new Error("not provisioned");
  const [, member, colleague, reviewer] = [...seeded.members.values()];
  if (!member || !colleague || !reviewer) throw new Error("seed failed");
  const workspaceId: Id<"ws"> = stored.workspaceId;
  return { workspaceId, buildBaseId: seeded.workspace._id, member, colleague, reviewer };
}
