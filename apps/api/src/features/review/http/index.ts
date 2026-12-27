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
import { listNewPeopleRoute, writeFirstEmailsRoute } from "./new-people-routes.ts";
import { getResearchRoute, researchCompaniesRoute, stopResearchRoute } from "./research-routes.ts";
import {
  approveRoute,
  editEmailRoute,
  getItemRoute,
  listQueueRoute,
  rejectRoute,
  undoRejectRoute,
} from "./review-routes.ts";

export { setReviewResearchRuns } from "./context.ts";
export { autoApprovalRoutes } from "./auto-routes.ts";
export { emailGroupRoutes } from "./group-routes.ts";

export const reviewRoutes: readonly ApiRoute[] = [
  listQueueRoute,
  getItemRoute,
  editEmailRoute,
  approveRoute,
  rejectRoute,
  undoRejectRoute,
];

export const calibrationRoutes: readonly ApiRoute[] = [
  getCalibrationRoute,
  startCalibrationRoute,
  markRoute,
  applyProposalRoute,
  dismissProposalRoute,
  // Researching a persona's companies beyond calibration (CR-121).
  getResearchRoute,
  researchCompaniesRoute,
  stopResearchRoute,
  // People added to a company after its research (CR-175).
  listNewPeopleRoute,
  writeFirstEmailsRoute,
];
