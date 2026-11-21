/** The persona agent's API (AC-F034-3), registered in `src/http/routes/index.ts` at `/v1/personas`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { getAgentRoute, resetAgentRoute, sendAgentMessageRoute } from "./routes.ts";

export const personaAgentRoutes: readonly ApiRoute[] = [
  getAgentRoute,
  sendAgentMessageRoute,
  resetAgentRoute,
];
