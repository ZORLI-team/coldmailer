/** The notifications API (F-031), registered at `/v1/notifications` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { getSlackRoute, removeSlackRoute, saveSlackRoute } from "./routes.ts";

export const notificationRoutes: readonly ApiRoute[] = [
  getSlackRoute,
  saveSlackRoute,
  removeSlackRoute,
];
