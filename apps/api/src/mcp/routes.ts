/**
 * The MCP endpoint's routes (F-049). All are public in the route registry:
 * the agent stack checks the agent's token itself (401 with the RFC 9728
 * challenge without a good one), and BuildBase signs its token requests.
 * None is in openapi.json: MCP clients and BuildBase call them, never the
 * typed client.
 *
 * - `/mcp` (POST, GET, DELETE): the MCP endpoint, and `/mcp/server-card`.
 * - `/.well-known/*`: the protected-resource metadata and the other agent
 *   discovery documents.
 * - `POST /v1/mcp/token`: BuildBase's `applicationTokenUrl`, called after
 *   consent and on every refresh to mint the agent's access token, verified
 *   with the agent client's secret or the sign-in client's (CR-111).
 * - `GET /v1/mcp/me`: BuildBase's `applicationProfileUrl` (CR-111): an agent
 *   or BuildBase checks an access token and gets the person's profile.
 */
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { workerSecretsOf } from "../config/index.ts";
import { defineRoute, PUBLIC, type ApiRoute } from "../http/registry.ts";
import type { Api, AppEnv } from "../http/types.ts";
import { mintAgentAccess } from "../platform/buildbase/index.ts";
import { agentRequestSecret } from "./agent-client.ts";
import { agentTokenSecret } from "./secret.ts";
import { withSkills } from "./skills/methods.ts";
import { agentStackFor } from "./stack.ts";

/** Where discovery documents are served. */
export const WELL_KNOWN_PATH = "/.well-known";
/** Where BuildBase asks for agent tokens: `${MCP_TOKEN_PREFIX}/token`. */
export const MCP_TOKEN_PREFIX = "/v1/mcp";

const OK = 200;

const answered = { 200: { description: "Answered by the agent stack." } } as const;

function endpointRoute(method: "get" | "post" | "delete", path: string, api: Api): ApiRoute {
  return defineRoute({
    permission: PUBLIC,
    route: createRoute({
      method,
      path,
      operationId: `mcp${method}${path === "/" ? "" : "ServerCard"}`,
      hide: true,
      tags: ["mcp"],
      summary: "The MCP endpoint (Streamable HTTP, stateless)",
      responses: answered,
    }),
    handler: async (c: Context<AppEnv>) => {
      if (method === "post")
        return withSkills(c.req.raw, async (request, extra) =>
          (await agentStackFor(c, api, extra)).routes.POST(request),
        );
      const { routes } = await agentStackFor(c, api);
      return (method === "get" ? routes.GET : routes.DELETE)(c.req.raw);
    },
  });
}

/** The MCP endpoint; `api` is the app its tools call, as the agent's person. */
export function mcpRoutes(api: Api): ApiRoute[] {
  return [
    endpointRoute("post", "/", api),
    endpointRoute("get", "/", api),
    endpointRoute("delete", "/", api),
    endpointRoute("get", "/server-card", api),
  ];
}

/** The agent discovery documents; `api` builds the same stack as the endpoint. */
export function agentDiscoveryRoutes(api: Api): ApiRoute[] {
  return [
    defineRoute({
      permission: PUBLIC,
      route: createRoute({
        method: "get",
        path: "/*",
        operationId: "agentDiscovery",
        hide: true,
        tags: ["mcp"],
        summary: "Agent discovery documents (RFC 9728 protected-resource metadata and others)",
        responses: answered,
      }),
      handler: async (c: Context<AppEnv>) =>
        (await agentStackFor(c, api)).serveAgentPath(c.req.raw),
    }),
  ];
}

export const agentTokenRoutes: ApiRoute[] = [
  defineRoute({
    permission: PUBLIC,
    route: createRoute({
      method: "post",
      path: "/token",
      operationId: "mintAgentToken",
      hide: true,
      tags: ["mcp"],
      summary: "Mint an agent's access token (BuildBase's applicationTokenUrl)",
      responses: answered,
    }),
    handler: async (c: Context<AppEnv>) => {
      const [clientSecret, secret] = await Promise.all([
        agentRequestSecret(c),
        agentTokenSecret(workerSecretsOf(c.env).MASTER_KEY),
      ]);
      const { status, body } = await mintAgentAccess({
        authorization: c.req.header("Authorization"),
        clientSecret,
        secret,
      });
      if (status !== OK) c.get("logger").warn("agent token request refused", { status });
      return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    },
  }),
];
