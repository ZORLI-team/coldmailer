/** The drafts API (F-030), registered in `src/http/routes/index.ts` under `/v1/drafts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { approveRoute, discardRoute, editRoute, rewriteRoute, undoRoute } from "./action-routes.ts";
import { draftVersionsRoute, getDraftRoute, threadDraftRoute } from "./read-routes.ts";
import { waitingSharedRoute } from "./waiting-route.ts";

export { threadDraftRoutes } from "./start-route.ts";

export const draftRoutes: readonly ApiRoute[] = [
  threadDraftRoute,
  // Before `/{id}`, which would otherwise take `waiting` as an id.
  waitingSharedRoute,
  getDraftRoute,
  draftVersionsRoute,
  approveRoute,
  undoRoute,
  editRoute,
  rewriteRoute,
  discardRoute,
];
