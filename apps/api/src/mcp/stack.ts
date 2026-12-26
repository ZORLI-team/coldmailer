/**
 * One request's agent stack (T-063 step 1, ported from the pinned MCP
 * starter and the T-004 spike): BuildBase's details from setup, the agent
 * token secret, the outreach tools, the per-person rate limit, and the
 * discovery documents BuildBase serves cached in KV, shared by every
 * isolate. Built per request, because a Worker sees its bindings only
 * inside one (the SDK documents `createAgentStack` as cheap and stateless).
 */
import { BRAND } from "@ce/brand";
import { KV_TTL_MIN_SECONDS } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { LogFields } from "@ce/core/logger";
import type { Context } from "hono";
import { rateLimiterOf, workerSecretsOf } from "../config/index.ts";
import { facadeFor } from "../http/routes/auth/current.ts";
import type { Api, AppEnv } from "../http/types.ts";
import {
  agentStackOf,
  AgentToolError,
  type AgentDiscoveryCache,
  type AgentResource,
  type AgentStack,
} from "../platform/buildbase/index.ts";
import { AGENT_CARDS } from "./cards/index.ts";
import { INSTRUCTIONS, TASK_INSTRUCTIONS } from "./instructions.ts";
import { limitPerPerson } from "./rate-limit.ts";
import { agentTokenSecret } from "./secret.ts";
import { SKILL_FILES } from "./skills/methods.ts";
import { agentToolsOf, TASK_WORK_TOOLS, TASKS_ONLY } from "./tools/index.ts";
import { appOriginOf } from "./tools/links.ts";
import type { OutreachContext } from "./workspace-api.ts";

/** Where the MCP endpoint is served, on the API's origin (F-049). */
export const MCP_PATH = "/mcp";

/** The MCP server's card and name: the brand's machine name (@ce/brand, CR-120). */
const SITE = Object.freeze({
  name: BRAND.slug,
  description:
    "Cold email outreach your AI agent works in: a unified inbox, reply drafts that wait for approval, and campaigns.",
});
const SERVER_INFO = Object.freeze({ name: BRAND.slug, version: "1.0.0" });

const DISCOVERY_PREFIX = "mcp-discovery:";

/** The SDK's discovery cache in the Worker's KV namespace. */
export function kvDiscoveryCache(kv: KVNamespace): AgentDiscoveryCache {
  return {
    get: async (key) => (await kv.get(`${DISCOVERY_PREFIX}${key}`)) ?? undefined,
    // Best effort: a refused write (KV allows one per key per second) only means the next
    // request fetches the document again (CR-123, PERF-11).
    set: (key, value, ttlSeconds) =>
      kv
        .put(`${DISCOVERY_PREFIX}${key}`, value, {
          expirationTtl: Math.max(ttlSeconds, KV_TTL_MIN_SECONDS),
        })
        .catch(() => undefined),
  };
}

/** The API's own origin: the runtime config's, else the request's. */
export function apiOrigin(c: Context<AppEnv>): string {
  const config = c.get("runtimeConfig");
  return config.ok ? config.config.apiBaseUrl : new URL(c.req.url).origin;
}

function executionOf(c: Context<AppEnv>): Context<AppEnv>["executionCtx"] | undefined {
  try {
    return c.executionCtx;
  } catch {
    // Tests call the app without one; the routes the tools call do not need it.
    return undefined;
  }
}

/**
 * A failed call for the log. A tool's refusal (`AgentToolError`) carries the
 * route's answer, so the line names that error code and status instead of
 * calling every refusal unexpected (CR-165); its message stays out of the log.
 */
function failureOf(error: unknown): LogFields {
  if (error instanceof AgentToolError) {
    const code = error.details?.["code"];
    return {
      code: typeof code === "string" ? code : error.code,
      kind: error.retryable ? "retryable" : "permanent",
      status: error.status ?? null,
    };
  }
  const { code, kind } = toAppError(error);
  return { code, kind };
}

/** The request's stack; `extra` resources are served to this request alone (the skills methods, CR-181). */
export async function agentStackFor(
  c: Context<AppEnv>,
  api: Api,
  extra: readonly AgentResource[] = [],
): Promise<AgentStack> {
  const [server, secret] = await Promise.all([
    facadeFor(c).server(),
    agentTokenSecret(workerSecretsOf(c.env).MASTER_KEY),
  ]);
  const origin = apiOrigin(c);
  const logger = c.get("logger");
  const custom: OutreachContext = {
    dispatch: async (request) => api.request(request, undefined, c.env, executionOf(c)),
    origin,
    correlationId: c.get("correlationId"),
    appOrigin: appOriginOf(c.get("runtimeConfig")),
  };
  const tools = agentToolsOf(api);
  const short = new URL(c.req.url).searchParams.get("tools") === TASKS_ONLY;
  return agentStackOf({
    server,
    siteUrl: origin,
    path: MCP_PATH,
    secret,
    site: SITE,
    serverInfo: SERVER_INFO,
    instructions: short ? TASK_INSTRUCTIONS : INSTRUCTIONS,
    tools: short ? tools.filter(({ name }) => TASK_WORK_TOOLS.has(name)) : tools,
    onlyWorkspaces: short,
    resources: [...AGENT_CARDS, ...extra],
    resourceTemplates: [...SKILL_FILES],
    context: () => custom,
    rateLimit: limitPerPerson(rateLimiterOf(c.env, "mcp")),
    cache: kvDiscoveryCache(c.env.CACHE),
    onError: (error, where) => {
      logger.warn("mcp call failed", {
        method: where.method,
        tool: where.tool ?? null,
        ...failureOf(error),
      });
    },
  });
}
