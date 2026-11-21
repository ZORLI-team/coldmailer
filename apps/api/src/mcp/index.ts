/**
 * The MCP endpoint (F-049, T-063): BuildBase's agent stack at `/mcp` with
 * the outreach tools of `tools/index.ts` and BuildBase's read-only
 * built-ins, agent sign-in through BuildBase (discovery, registration,
 * consent and refresh are BuildBase's; the API mints and verifies its own
 * tokens), tools that act as the granting person through the API's own
 * routes, replies that always wait for a person's approval, and a
 * per-person rate limit on Cloudflare's rate limiting binding.
 */
export {
  agentDiscoveryRoutes,
  agentTokenRoutes,
  MCP_TOKEN_PREFIX,
  mcpRoutes,
  WELL_KNOWN_PATH,
} from "./routes.ts";
export { MCP_PATH } from "./stack.ts";
export { checkAgentEndpoint, MCP_ERRORS, mcpConnectionRoutes } from "./connection.ts";
export { agentProfileRoutes } from "./profile.ts";
export {
  AGENT_CLIENT_ERRORS,
  AGENT_CLIENT_SECRET,
  agentClientOf,
  agentClientSection,
  placeOf,
  removeAgentClient,
  saveAgentClient,
  savedAgentClient,
  type AgentClientView,
} from "./agent-client.ts";
export { RATE_LIMIT_BINDING } from "./rate-limit.ts";
export { OUTREACH_TOOLS, WORKSPACE_AUTONOMY, defineOutreachTool } from "./tools/index.ts";
