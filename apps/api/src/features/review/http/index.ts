/** The review API (F-041): `/v1/review`, and the calibration routes registered under `/v1/personas`. */
import type { ApiRoute } from "../../../http/registry.ts";
import {
  applyProposalRoute,
  dismissProposalRoute,
  getCalibrationRoute,
  markRoute,
  startCalibrationRoute,
} from "./calibration-routes.ts";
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
