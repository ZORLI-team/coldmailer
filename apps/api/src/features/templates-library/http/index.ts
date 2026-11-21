/** The template library API (F-035), registered in `src/http/routes/index.ts` at `/v1/template-library`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  listPersonaTemplatesRoute,
  listSequenceTemplatesRoute,
  startPersonaTemplateRoute,
  startSequenceTemplateRoute,
} from "./routes.ts";

export const templateLibraryRoutes: readonly ApiRoute[] = [
  listPersonaTemplatesRoute,
  startPersonaTemplateRoute,
  listSequenceTemplatesRoute,
  startSequenceTemplateRoute,
];
