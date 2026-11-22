/**
 * The review API (F-041): `/v1/review`, and the calibration and research
 * (CR-121) routes registered under `/v1/personas`.
 */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  applyProposalRoute,
  dismissProposalRoute,
  getCalibrationRoute,
  markRoute,
  startCalibrationRoute,
} from "./calibration-routes.ts";
import { getResearchRoute, researchCompaniesRoute, stopResearchRoute } from "./research-routes.ts";
import { approveRoute, getItemRoute, listQueueRoute, rejectRoute } from "./review-routes.ts";

export { setReviewResearchRuns } from "./context.ts";

export const reviewRoutes: readonly ApiRoute[] = [
  listQueueRoute,
  getItemRoute,
  approveRoute,
  rejectRoute,
];

export const calibrationRoutes: readonly ApiRoute[] = [
  getCalibrationRoute,
  startCalibrationRoute,
  markRoute,
  applyProposalRoute,
  dismissProposalRoute,
];

/** Researching a persona's companies beyond calibration (CR-121), also under `/v1/personas`. */
export const researchBatchRoutes: readonly ApiRoute[] = [
  getResearchRoute,
  researchCompaniesRoute,
  stopResearchRoute,
];
