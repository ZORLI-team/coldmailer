/**
 * The prospects API (F-036), registered in `src/http/routes/index.ts`:
 * `/v1/companies`, `/v1/imports` and `/v1/discovery`.
 */
import { archiveRoutes } from "../../archiving/routes.ts";
import type { ApiRoute } from "../../../http/registry.ts";
import { getCompanyRoute, listCompaniesRoute } from "./company-routes.ts";
import {
  listProvidersRoute,
  removeProviderKeyRoute,
  saveProviderKeyRoute,
  searchRoute,
} from "./discovery-routes.ts";
import {
  getImportRoute,
  listImportsRoute,
  previewImportRoute,
  runImportRoute,
} from "./import-routes.ts";

export const companyRoutes: readonly ApiRoute[] = [
  listCompaniesRoute,
  getCompanyRoute,
  ...archiveRoutes("company"),
];
export const importRoutes: readonly ApiRoute[] = [
  previewImportRoute,
  runImportRoute,
  listImportsRoute,
  getImportRoute,
];
export const discoveryRoutes: readonly ApiRoute[] = [
  listProvidersRoute,
  saveProviderKeyRoute,
  removeProviderKeyRoute,
  searchRoute,
];
