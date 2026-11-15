import { Hono } from "hono";
import { handleAgentRequest, SPIKE_MCP_PATH } from "./mcp.ts";
import { signInRoutes } from "./sign-in.ts";

/**
 * The T-004 spike: BuildBase sign-in and MCP on the API Worker. Since T-008
 * it is no longer mounted on the Worker (its routes declare no permission);
 * it stays as the reference that T-014 (sign-in) and T-063 (MCP) port, and
 * its tests run it directly.
 */
export function spikeApp(): Hono {
  const app = new Hono();
  app.route("/spike", signInRoutes());
  app.all(SPIKE_MCP_PATH, handleAgentRequest);
  app.get("/.well-known/*", handleAgentRequest);
  return app;
}
