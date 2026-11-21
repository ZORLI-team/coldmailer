/** The send API (T-053 step 7): stuck sends, registered as `/v1/sends`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { listStuckRoute, settleStuckRoute } from "./stuck-routes.ts";

export const sendRoutes: readonly ApiRoute[] = [listStuckRoute, settleStuckRoute];
