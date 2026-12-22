/** The personas API (F-034), registered in `src/http/routes/index.ts` at `/v1/personas`. */
import { archiveRoutes } from "../../archiving/routes.ts";
import type { ApiRoute } from "../../../http/registry.ts";
import { draftPersonaRoute } from "./draft-route.ts";
import {
  createPersonaRoute,
  getPersonaRoute,
  listPersonasRoute,
  savePersonaRoute,
} from "./routes.ts";

export { PERSONAS_UPDATE } from "./context.ts";

export const personaRoutes: readonly ApiRoute[] = [
  listPersonasRoute,
  createPersonaRoute,
  draftPersonaRoute,
  getPersonaRoute,
  savePersonaRoute,
  ...archiveRoutes("persona"),
];
