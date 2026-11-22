/**
 * The sequences API (F-032), registered in `src/http/routes/index.ts`:
 * `/v1/sequences` (sequences and their enrolments) and `/v1/enrollments`.
 */
import { archiveRoutes } from "../../archiving/routes.ts";
import type { ApiRoute } from "../../../http/registry.ts";
import { enrolRoute, listEnrollmentsRoute, stopEnrollmentRoute } from "./enrollment-routes.ts";
import {
  createSequenceRoute,
  getSequenceRoute,
  listSequencesRoute,
  saveSequenceRoute,
} from "./sequence-routes.ts";

export { setSequenceRunsFactory } from "./context.ts";
export { CAMPAIGNS_LAUNCH } from "./sequence-routes.ts";

export const sequenceRoutes: readonly ApiRoute[] = [
  listSequencesRoute,
  createSequenceRoute,
  getSequenceRoute,
  saveSequenceRoute,
  enrolRoute,
  listEnrollmentsRoute,
  ...archiveRoutes("sequence"),
];

export const enrollmentRoutes: readonly ApiRoute[] = [stopEnrollmentRoute];
