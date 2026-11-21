/** Platform routes served at the root: health and the app's runtime config. */
import type { ApiRoute } from "../../registry.ts";
import { configRoute } from "./config.ts";
import { healthRoute } from "./health.ts";

export const platformRoutes: readonly ApiRoute[] = [healthRoute, configRoute];
