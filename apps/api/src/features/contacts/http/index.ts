/** The contacts API (F-039), registered in `src/http/routes/index.ts` as `/v1/contacts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  listEmailsRoute,
  listProvidersRoute,
  removeProviderKeyRoute,
  saveProviderKeyRoute,
} from "./routes.ts";

export { setContactsClock } from "./routes.ts";

export const contactRoutes: readonly ApiRoute[] = [
  listProvidersRoute,
  saveProviderKeyRoute,
  removeProviderKeyRoute,
  listEmailsRoute,
];
