/** The provider apps API (F-017), registered at `/v1/provider-apps` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  addInstanceProviderAppRoute,
  listInstanceProviderAppsRoute,
  updateInstanceProviderAppRoute,
} from "./instance-routes.ts";
import {
  addProviderAppRoute,
  listProviderAppsRoute,
  updateProviderAppRoute,
} from "./workspace-routes.ts";

export { PROVIDER_APP_REDIRECT_PATH, redirectUriOf, setProviderAppsClock } from "./context.ts";

export const providerAppRoutes: readonly ApiRoute[] = [
  listInstanceProviderAppsRoute,
  addInstanceProviderAppRoute,
  updateInstanceProviderAppRoute,
  listProviderAppsRoute,
  addProviderAppRoute,
  updateProviderAppRoute,
];
