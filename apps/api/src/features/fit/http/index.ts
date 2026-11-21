/** The fit API (F-038), registered in `src/http/routes/index.ts` as `/v1/fit`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { getFitRoute, listRejectedRoute, moveBackRoute } from "./routes.ts";

export const fitRoutes: readonly ApiRoute[] = [listRejectedRoute, getFitRoute, moveBackRoute];
