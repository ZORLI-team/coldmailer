/**
 * Whether agents can connect (T-088, CR-110): the API asks its own MCP
 * endpoint, in-process, for the server card (`/mcp/server-card`) and the
 * RFC 9728 protected-resource metadata
 * (`/.well-known/oauth-protected-resource/mcp`), and the endpoint is ready
 * when both answer, the metadata names the endpoint, and it names an
 * authorization server (BuildBase); agent sign-in is ready once a BuildBase
 * agent client is saved too (CR-111). In-process, because a Worker cannot
 * fetch its own workers.dev address. Used by the deployment screen's `mcp`
 * check and by `GET /v1/mcp/connection`, which Settings → Developers reads
 * to tell a person the MCP URL and whether agent sign-in is ready. Neither
 * calls a tool, signs anyone in or changes anything.
 */
import { AppError, defineErrorCode, toAppError } from "@ce/core/errors";
import { createRoute, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { defineRoute, type ApiRoute } from "../http/registry.ts";
import { errorResponse } from "../http/routes/platform/error-schema.ts";
import type { Api, AppEnv } from "../http/types.ts";
import { SETUP_ERRORS } from "../platform/setup/index.ts";
import { placeOf, savedAgentClient } from "./agent-client.ts";
import { WELL_KNOWN_PATH } from "./routes.ts";
import { apiOrigin, MCP_PATH } from "./stack.ts";

export const MCP_ERRORS = Object.freeze({
  endpointUnavailable: defineErrorCode("mcp.endpoint_unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "The MCP endpoint did not answer its server card or protected-resource metadata; check BuildBase's details on the deployment screen.",
  }),
  metadataInvalid: defineErrorCode("mcp.metadata_invalid", {
    kind: "permanent",
    status: 503,
    description:
      "The protected-resource metadata does not name this MCP endpoint and an authorization server; check the app addresses and BuildBase's details.",
  }),
});

const RESOURCES_READ = "resources.read";

const metadataSchema = z.object({
  resource: z.string(),
  authorization_servers: z.array(z.string()).min(1),
});

/** Where the endpoint and its metadata are, on the API's own origin. */
export function agentEndpoints(origin: string) {
  return {
    endpoint: `${origin}${MCP_PATH}`,
    card: `${origin}${MCP_PATH}/server-card`,
    metadata: `${origin}${WELL_KNOWN_PATH}/oauth-protected-resource${MCP_PATH}`,
  };
}

let selfApi: Api | null = null;

function executionOf(c: Context<AppEnv>): Context<AppEnv>["executionCtx"] | undefined {
  try {
    return c.executionCtx;
  } catch {
    // Tests call the app without one; the endpoint's documents do not need it.
    return undefined;
  }
}

/** One of the endpoint's documents, or the reason it did not answer. */
async function documentAt(c: Context<AppEnv>, api: Api, url: string): Promise<unknown> {
  const response = await api.request(
    new Request(url, { headers: { Accept: "application/json" } }),
    undefined,
    c.env,
    executionOf(c),
  );
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  const parsed = z.object({ error: z.object({ code: z.string() }) }).safeParse(body);
  const code = parsed.success ? parsed.data.error.code : null;
  if (code === SETUP_ERRORS.required.code) throw new AppError(SETUP_ERRORS.required);
  throw new AppError(MCP_ERRORS.endpointUnavailable, {
    details: { status: response.status, code },
  });
}

/** Checks the endpoint answers; its details name the endpoint and BuildBase. Throws why not. */
export async function checkAgentEndpoint(
  c: Context<AppEnv>,
): Promise<{ endpoint: string; authorizationServer: string }> {
  if (selfApi === null) throw new AppError(MCP_ERRORS.endpointUnavailable);
  const where = agentEndpoints(apiOrigin(c));
  await documentAt(c, selfApi, where.card);
  const metadata = metadataSchema.safeParse(await documentAt(c, selfApi, where.metadata));
  if (!metadata.success || metadata.data.resource !== where.endpoint)
    throw new AppError(MCP_ERRORS.metadataInvalid);
  return {
    endpoint: where.endpoint,
    authorizationServer: metadata.data.authorization_servers[0] ?? "",
  };
}

export const agentConnectionSchema = z
  .strictObject({
    endpoint: z.string().openapi({ description: "The MCP URL an agent connects to." }),
    ready: z.boolean().openapi({
      description: "The endpoint answers and names BuildBase as its authorization server.",
    }),
    problem: z
      .strictObject({ code: z.string(), message: z.string() })
      .nullable()
      .openapi({ description: "Why agents cannot connect yet; null when ready." }),
  })
  .openapi("AgentConnection");

/** `GET /v1/mcp/connection`; `api` is the app whose endpoint is checked. */
export function mcpConnectionRoutes(api: Api): ApiRoute[] {
  selfApi = api;
  return [
    defineRoute({
      permission: RESOURCES_READ,
      route: createRoute({
        method: "get",
        path: "/connection",
        operationId: "getAgentConnection",
        tags: ["mcp"],
        summary: "The MCP URL and whether agents can sign in to it",
        responses: {
          200: {
            description: "Where agents connect, and whether that works now.",
            content: { "application/json": { schema: agentConnectionSchema } },
          },
          401: errorResponse("Not signed in."),
          403: errorResponse("Missing the `resources.read` permission."),
        },
      }),
      handler: async (c) => {
        const endpoint = agentEndpoints(apiOrigin(c)).endpoint;
        c.header("Cache-Control", "no-store");
        try {
          await checkAgentEndpoint(c);
          // Agents sign in only through the BuildBase agent client (CR-111).
          await savedAgentClient(placeOf(c));
          return c.json({ endpoint, ready: true, problem: null }, 200);
        } catch (error) {
          const { code, message } = toAppError(error);
          c.get("logger").warn("mcp connection not ready", { code });
          return c.json({ endpoint, ready: false, problem: { code, message } }, 200);
        }
      },
    }),
  ];
}
