/**
 * The tracking controls API (F-046) and a message's labelled activity
 * (F-047), registered at `/v1/tracking` in `src/http/routes/index.ts`.
 */
import type { ApiRoute } from "../../../http/registry.ts";
import { messageActivityRoute } from "../classify/http/routes.ts";
import { listControlsRoute, setCampaignControlRoute, setStepControlRoute } from "./routes.ts";

export const trackingRoutes: readonly ApiRoute[] = [
  listControlsRoute,
  setCampaignControlRoute,
  setStepControlRoute,
  messageActivityRoute,
];
