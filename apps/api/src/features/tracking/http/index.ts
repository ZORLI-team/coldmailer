/** The tracking controls API (F-046), registered at `/v1/tracking` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { listControlsRoute, setCampaignControlRoute, setStepControlRoute } from "./routes.ts";

export const trackingRoutes: readonly ApiRoute[] = [
  listControlsRoute,
  setCampaignControlRoute,
  setStepControlRoute,
];
