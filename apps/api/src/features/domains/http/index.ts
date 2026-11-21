/** The sending domains API (F-022), registered at `/v1/domains` in `src/http/routes/index.ts`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  forgetCloudflareTokenRoute,
  saveCloudflareTokenRoute,
  writeRecordsRoute,
} from "./cloudflare-routes.ts";
import {
  addDomainRoute,
  checkDomainRoute,
  listDomainsRoute,
  removeDomainRoute,
  updateDomainRoute,
} from "./routes.ts";

export { setDomainsClock } from "./context.ts";
export { DOMAINS_READ, DOMAINS_UPDATE } from "./routes.ts";

// The token's fixed path comes before `/{id}`, so `DELETE /cloudflare-token` is not read as an id.
export const domainRoutes: readonly ApiRoute[] = [
  saveCloudflareTokenRoute,
  forgetCloudflareTokenRoute,
  listDomainsRoute,
  addDomainRoute,
  updateDomainRoute,
  checkDomainRoute,
  writeRecordsRoute,
  removeDomainRoute,
];
