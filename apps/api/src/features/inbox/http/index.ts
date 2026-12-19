/** The inbox API (F-028), registered in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { assignThreadRoute } from "./assign-route.ts";
import { issueLiveTicketRoute, openLiveRoute } from "./live-routes.ts";
import { searchThreadsRoute } from "./search-routes.ts";
import {
  getThreadRoute,
  listThreadsRoute,
  pickIntentRoute,
  threadCountsRoute,
} from "./thread-routes.ts";
import { listViewsRoute, removeViewRoute, saveViewRoute } from "./view-routes.ts";

export { setInboxClock } from "./context.ts";
export { LIVE_PATH } from "./live-routes.ts";
export { THREADS_LABEL, THREADS_READ } from "./thread-routes.ts";

export const threadRoutes: readonly ApiRoute[] = [
  listThreadsRoute,
  threadCountsRoute,
  getThreadRoute,
  pickIntentRoute,
  assignThreadRoute,
];
export const searchRoutes: readonly ApiRoute[] = [searchThreadsRoute];
export const liveRoutes: readonly ApiRoute[] = [issueLiveTicketRoute, openLiveRoute];
export const savedViewRoutes: readonly ApiRoute[] = [
  listViewsRoute,
  saveViewRoute,
  removeViewRoute,
];
