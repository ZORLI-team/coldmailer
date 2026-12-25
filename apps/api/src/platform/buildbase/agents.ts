/**
 * BuildBase's agent stack (F-049), the only code that imports
 * `@buildbase/sdk/mcp` and the root entry's `handleAppTokenRequest`. The MCP
 * endpoint (`src/mcp/`) builds its stack here per request (a Worker sees its
 * variables only inside one), and mints agent access tokens here when
 * BuildBase's authorization server asks for one after consent or a refresh.
 *
 * BuildBase runs the OAuth flow (discovery, client registration, consent,
 * PKCE, refresh); the API signs and verifies its own tokens with a secret
 * BuildBase never sees, and each token carries the granting person's
 * BuildBase session, encrypted, so every tool acts as that person. Built-in
 * tools are BuildBase's read-only ones only (AC-F049-2).
 */
import { handleAppRevokeRequest, handleAppTokenRequest } from "@buildbase/sdk";
import {
  buildbaseAuth,
  createAgentStack,
  extractBearerToken,
  defineMcpResource,
  defineMcpResourceTemplate,
  defineMcpTool,
  mcpText,
  McpToolError,
  MCP_UNTRUSTED_DATA_NOTE,
  mintAgentToken,
  type AgentStack,
  type AgentStackConfig,
  type AnyMcpTool,
  type McpAuthInfo,
  type McpResourceDefinition,
  type McpResourceTemplateDefinition,
  type McpToolAnnotations,
  type McpToolContext,
  type McpToolErrorCode,
  type McpToolResult,
} from "@buildbase/sdk/mcp";

export {
  defineMcpResource as defineAgentResource,
  defineMcpResourceTemplate as defineAgentResourceTemplate,
  defineMcpTool as defineAgentTool,
  mcpText as agentText,
  McpToolError as AgentToolError,
  MCP_UNTRUSTED_DATA_NOTE as AGENT_UNTRUSTED_DATA_NOTE,
};
export type {
  AgentStack,
  AnyMcpTool as AgentTool,
  McpAuthInfo as AgentAuth,
  McpResourceDefinition as AgentResource,
  McpResourceTemplateDefinition as AgentResourceTemplate,
  McpToolAnnotations as AgentToolAnnotations,
  McpToolContext as AgentToolContext,
  McpToolErrorCode as AgentToolErrorCode,
  McpToolResult as AgentToolResult,
};

/** Where discovery documents fetched from BuildBase are cached (the SDK's store). */
export type AgentDiscoveryCache = NonNullable<NonNullable<AgentStackConfig["discovery"]>["cache"]>;

/** What one request's agent stack is built from. */
export interface AgentStackOptions {
  /** BuildBase's public details from setup. */
  server: { readonly serverUrl: string; readonly orgId: string };
  /** The API's own origin, without a trailing slash. */
  siteUrl: string;
  /** The MCP endpoint's path on `siteUrl`. */
  path: string;
  /** The API's agent token secret: signs and verifies agent access tokens. */
  secret: string;
  site: { name: string; description: string };
  serverInfo: { name: string; version: string };
  instructions: string;
  /** The API's own tools; BuildBase's read-only built-ins are added. */
  tools: AnyMcpTool[];
  /** Of the built-ins only the one that names the person's workspaces (CR-189). */
  onlyWorkspaces?: boolean;
  /** What the server serves to read: the cards its tools are shown in (CR-159). */
  resources: McpResourceDefinition[];
  /** What it serves by address: the files of the workspaces' skills (CR-181). */
  resourceTemplates: McpResourceTemplateDefinition[];
  /** What the tools receive as `ctx.custom`, per call. */
  context: (auth: McpAuthInfo | null) => unknown;
  /** Runs after the token is verified, before anything else; `ok: false` answers 429. */
  rateLimit: (auth: McpAuthInfo | null) => Promise<{ ok: boolean; retryAfter?: number }>;
  cache: AgentDiscoveryCache;
  /** Tool and auth failures, for the log. */
  onError: (error: Error, where: { method: string; tool?: string }) => void;
}

/** The agent stack: the MCP endpoint, its server card and the discovery documents. */
export function agentStackOf(options: AgentStackOptions): AgentStack {
  return createAgentStack({
    serverUrl: options.server.serverUrl,
    orgId: options.server.orgId,
    siteUrl: options.siteUrl,
    site: options.site,
    secret: options.secret,
    mcp: {
      path: options.path,
      serverInfo: options.serverInfo,
      tools: options.tools,
      builtinTools: options.onlyWorkspaces === true ? { include: ["list_workspaces"] } : "readonly",
      handler: {
        instructions: options.instructions,
        resources: options.resources,
        resourceTemplates: options.resourceTemplates,
        context: (auth) => options.context(auth),
        rateLimit: (auth) => options.rateLimit(auth),
        onError: options.onError,
      },
    },
    discovery: { cache: options.cache },
  });
}

/** What the API answers BuildBase's request for an agent token (`applicationTokenUrl`). */
export interface AgentTokenAnswer {
  status: number;
  body: { success: boolean; token: string; message: string; expiresIn?: number };
}

/**
 * Verifies BuildBase's request (a JWT signed with the agent client's secret,
 * CR-111) and mints the agent's access token: signed with `secret`, its
 * audience the resource the agent asked for, the person's session encrypted
 * inside. The same for a first grant and every refresh (AC-F049-1).
 */
export async function mintAgentAccess(options: {
  authorization: string | null | undefined;
  clientSecret: string;
  secret: string;
}): Promise<AgentTokenAnswer> {
  return handleAppTokenRequest({
    authorization: options.authorization,
    clientSecret: options.clientSecret,
    mintToken: (claims) => mintAgentToken({ claims, secret: options.secret }),
  });
}

/** What BuildBase says when an agent's grant ends (`applicationRevokeUrl`). */
export interface AgentRevocation {
  userId: string;
  clientId: string;
  reason: string;
}

/**
 * Verifies BuildBase's revoke request (signed with the same client secret)
 * and runs `onRevoke`; 401 when the signature does not verify (CR-111).
 */
export async function revokeAgentAccess(options: {
  authorization: string | null | undefined;
  clientSecret: string;
  onRevoke: (revocation: AgentRevocation) => Promise<void>;
}): Promise<{ status: number; body: { success: boolean; message?: string } }> {
  return handleAppRevokeRequest({
    authorization: options.authorization,
    clientSecret: options.clientSecret,
    onRevoke: ({ userId, clientId, reason }) => options.onRevoke({ userId, clientId, reason }),
  });
}

/**
 * Verifies an agent's access token exactly as the MCP endpoint does (CR-111):
 * the signature with `secret`, the expiry, and an audience that is one of
 * `resource`. Answers the token's person and grant, or null for a missing,
 * altered, expired or misdirected token. The BuildBase session inside is
 * decrypted for the caller to use, never to answer.
 */
export async function verifyAgentAccess(options: {
  authorization: string | null | undefined;
  secret: string;
  resource: string[];
}): Promise<(McpAuthInfo & { expiresAt: number | null }) | null> {
  const token = extractBearerToken(options.authorization);
  if (token === null) return null;
  const auth = buildbaseAuth({
    secret: options.secret,
    resource: options.resource,
    requireAudience: true,
  });
  try {
    const verified = await auth.verify(token, { method: "GET", headers: {} });
    if (verified === null) return null;
    const exp = verified.claims?.["exp"];
    return { ...verified, expiresAt: typeof exp === "number" ? exp : null };
  } catch {
    // Any verification failure is a refused token; the caller answers the 401 challenge.
    return null;
  }
}
