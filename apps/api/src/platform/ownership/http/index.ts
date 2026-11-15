/** The ownership API (F-013), registered in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { listResourcesRoute, shareResourceRoute } from "./resource-routes.ts";
import { listTransfersRoute, transferItemsRoute } from "./transfer-routes.ts";

export { RESOURCES_READ, RESOURCES_SHARE } from "./resource-routes.ts";
export { OWNERSHIP_MANAGE, viewerOf } from "./viewer.ts";

export const resourceRoutes: readonly ApiRoute[] = [listResourcesRoute, shareResourceRoute];
export const ownershipRoutes: readonly ApiRoute[] = [listTransfersRoute, transferItemsRoute];
