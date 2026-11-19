/**
 * The MCP endpoint's Workers test harness: the drafts API's harness (first-run
 * setup against the fake BuildBase, the real guards, workspaces provisioned
 * by signed webhooks), an MCP client that speaks JSON-RPC over one POST, and
 * BuildBase's side of agent sign-in: its signed request to the token route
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
import { MCP_PATH } from "../stack.ts";

export const ENDPOINT = `${API_ORIGIN}${MCP_PATH}`;
export const TOKEN_URL = `${API_ORIGIN}/v1/mcp/token`;
export const METADATA_URL = `${API_ORIGIN}/.well-known/oauth-protected-resource${MCP_PATH}`;

const SECONDS = 1000;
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
}

/** BuildBase asking the API for `user`'s agent token; a new BuildBase session per grant. */
export async function requestToken(api: WebhooksApi, user: FakeUser, options: GrantOptions = {}) {
  const now = Math.floor(Date.now() / SECONDS);
  const jwt = await platformJwt(
    {
      id: user._id,
      email: user.email,
      sessionId: api.fake.signIn(user._id),
      resource: options.resource ?? ENDPOINT,
      grantType: options.grantType ?? "authorization_code",
      clientId: "agent-client",
      iat: now,
      exp: now + GRANT_LIFETIME_SECONDS,
    },
    options.clientSecret ?? api.fake.config.clientSecret,
  );
  return api.app.request(
    TOKEN_URL,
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
