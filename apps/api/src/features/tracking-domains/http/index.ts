/** The tracking domains API (F-045), registered at `/v1/tracking-domains` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  addTrackingDomainRoute,
  checkTrackingDomainRoute,
  listTrackingDomainsRoute,
  removeTrackingDomainRoute,
  updateTrackingDomainRoute,
} from "./routes.ts";
import { forgetSetupRoute, readSetupRoute, saveSetupRoute } from "./setup-routes.ts";

export { setTrackingClock } from "./context.ts";

// The setup's fixed path comes before `/{id}`, so `DELETE /setup` is not read as an id.
export const trackingDomainRoutes: readonly ApiRoute[] = [
  readSetupRoute,
  saveSetupRoute,
  forgetSetupRoute,
  listTrackingDomainsRoute,
  addTrackingDomainRoute,
  updateTrackingDomainRoute,
  checkTrackingDomainRoute,
  removeTrackingDomainRoute,
];
