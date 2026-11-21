import { createAgentStack, defineMcpTool } from "@buildbase/sdk/mcp";
import type { Context } from "hono";
import { z } from "zod";
import type { SpikeEnv } from "./env.ts";
import { readSpikeEnv } from "./env.ts";

/** Where the spike serves MCP, relative to the Worker's origin. */
export const SPIKE_MCP_PATH = "/spike/mcp";

export const helloTool = defineMcpTool({
  name: "hello",
  title: "Say hello",
  description: "Greets the caller by name. Proves custom tools run in the API Worker.",
  inputSchema: z.object({ name: z.string().min(1).describe("Who to greet.") }),
  annotations: { readOnlyHint: true, openWorldHint: false },
  execute: ({ name }) => Promise.resolve({ greeting: `Hello, ${name}` }),
});

/**
 * The BuildBase agent stack, ported from the pinned MCP starter
 * (docs/SOURCES.md): one custom tool plus the read-only built-in that reads the
 * granting person's profile under their BuildBase session. Built per request,
 * because a Worker sees its variables only inside a request; the SDK documents
 * that `createAgentStack` is cheap and stateless.
 */
export function spikeAgentStack(env: SpikeEnv, origin: string) {
  return createAgentStack({
    serverUrl: env.BUILDBASE_SERVER_URL,
    orgId: env.BUILDBASE_ORG_ID,
    siteUrl: origin,
    site: { name: "coldmailer", description: "Cold email outreach with AI research." },
    secret: env.AGENT_TOKEN_SECRET,
    mcp: {
      path: SPIKE_MCP_PATH,
      serverInfo: { name: "coldmailer-spike", version: "0.0.0" },
      tools: [helloTool],
      builtinTools: { include: ["get_user_profile"] },
    },
  });
}

/** Answers the MCP endpoint and the agent discovery documents under `/.well-known`. */
export async function handleAgentRequest(c: Context): Promise<Response> {
  const config = readSpikeEnv(c.env);
  if (!config.ok)
    return c.json({ error: { code: "not_configured", missing: config.missing } }, 503);
  const url = new URL(c.req.url);
  const agent = spikeAgentStack(config.env, url.origin);
  if (url.pathname === SPIKE_MCP_PATH) return agent.mcp.fetch(c.req.raw);
  const document = await agent.serveAgentPath(c.req.raw);
  return document.status === 404 ? c.notFound() : document;
}
