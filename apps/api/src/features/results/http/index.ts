/** The results API (F-043), registered as `/v1/results`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { getResultsRoute, getResultThreadsRoute } from "./routes.ts";

export { setResultsClock } from "./routes.ts";
export const resultRoutes: readonly ApiRoute[] = [getResultsRoute, getResultThreadsRoute];
