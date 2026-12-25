/** The campaigns API (F-042), registered as `/v1/campaigns`. */
import type { ApiRoute } from "../../../http/registry.ts";
import { archiveCampaignRoute } from "../archive/route.ts";
import {
  createCampaignRoute,
  getCampaignRoute,
  listCampaignsRoute,
  updateCampaignRoute,
} from "./campaign-routes.ts";
import {
  directoryRoute,
  importDncRoute,
  listDncRoute,
  removeDncRoute,
  suppressPersonRoute,
} from "./list-routes.ts";
import {
  countCampaignEnrollmentsRoute,
  launchCampaignRoute,
  listCampaignEnrollmentsRoute,
  pauseCampaignRoute,
  resumeCampaignRoute,
} from "./state-routes.ts";

export const campaignRoutes: readonly ApiRoute[] = [
  listCampaignsRoute,
  createCampaignRoute,
  listDncRoute,
  importDncRoute,
  suppressPersonRoute,
  removeDncRoute,
  directoryRoute,
  getCampaignRoute,
  updateCampaignRoute,
  launchCampaignRoute,
  pauseCampaignRoute,
  resumeCampaignRoute,
  archiveCampaignRoute,
  listCampaignEnrollmentsRoute,
  countCampaignEnrollmentsRoute,
];
