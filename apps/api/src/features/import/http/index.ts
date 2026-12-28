/**
 * The prospects API (F-036), registered in `src/http/routes/index.ts`:
 * `/v1/companies` and `/v1/imports`.
 */
import { accountRoutes } from "../../accounts/http/index.ts";
import { archiveRoutes } from "../../archiving/routes.ts";
import type { ApiRoute } from "../../../http/registry.ts";
import { getCompanyRoute, listCompaniesRoute } from "./company-routes.ts";
import {
  getImportRoute,
  listImportsRoute,
  previewImportRoute,
  runImportRoute,
  undoImportRoute,
} from "./import-routes.ts";

export const companyRoutes: readonly ApiRoute[] = [
  listCompaniesRoute,
  getCompanyRoute,
  ...archiveRoutes("company"),
  // Account memory (CR-124): what the workspace told the company, under `/{id}/account`.
  ...accountRoutes,
];
export const importRoutes: readonly ApiRoute[] = [
  previewImportRoute,
  runImportRoute,
  listImportsRoute,
  getImportRoute,
  undoImportRoute,
];
