import { Hono } from "hono";
import { handleAgentRequest, SPIKE_MCP_PATH } from "./mcp.ts";
import { signInRoutes } from "./sign-in.ts";

/**
 * The T-004 spike: BuildBase sign-in and MCP on the API Worker. Removed or
 * replaced by T-008 (route registry), T-014 (sign-in) and T-063 (MCP).
 */
export function spikeApp(): Hono {
  const app = new Hono();
  app.route("/spike", signInRoutes());
  app.all(SPIKE_MCP_PATH, handleAgentRequest);
  app.get("/.well-known/*", handleAgentRequest);
  return app;
}
