/**
 * The review queue and calibration (F-041). A person approves a
 * researched contact's angle (editing its slot texts or not) and the
 * contact is enrolled in a sequence through the sequence engine's `enrol`,
 * or rejects it with a reason from a fixed list (AC-F041-1); each decision
 * is an `angle_reviews` row with `angle.approved` or `angle.rejected`,
 * which records edits per persona version and angle (AC-F041-3).
 * Calibration researches CALIBRATION_SAMPLE_SIZE companies for a persona,
 * a person marks each a fit or not, and the marks and rejections are
 * turned into proposed persona changes (AC-F041-2). For the features that
 * follow:
 *
 * - campaigns (T-053) approve into the campaign's sequence and pool with
 *   `approveAngle` instead of a sequence the person picks;
 * - results (T-054) read `angle.approved` (persona version, angle, edited).
 *
 * Beyond calibration (CR-121), a person asks to research the rest of the
 * workspace's companies for a persona: a research batch, started a few
 * runs at a time from the research queue by `researchBatchAdvancer`. People
 * added to a company after its research get their first emails from the
 * research it has (CR-175, `new-people/`).
 *
 * First emails that passed every check may be approved in a group by reading
 * a sample of them (CR-185, `groups/`), or automatically when they meet every
 * item of a checklist an admin turned on (CR-241, `auto/`).
 */
export { approveAngle, type ApproveContext, type ApproveInput } from "./approve.ts";
export { startCalibration } from "./calibration/start.ts";
export { calibrationView } from "./calibration/view.ts";
export { reviewableAngle, slotTextsOf } from "./detail.ts";
export { REVIEW_ERRORS } from "./errors.ts";
export {
  CALIBRATION_MARKS,
  REJECT_REASONS,
  type CalibrationMark,
  type RejectReason,
} from "./events.ts";
export { EMAIL_GROUP_ERRORS } from "./groups/errors.ts";
export { emailGroupWorker, EMAIL_GROUP_HANDLER } from "./groups/handlers.ts";
export { autoApprovalEnder, AUTO_APPROVAL_HANDLER } from "./auto/handlers.ts";
export { approveStrongEmails } from "./auto/run.ts";
export {
  autoApprovalRoutes,
  calibrationRoutes,
  emailGroupRoutes,
  reviewRoutes,
  setReviewResearchRuns,
} from "./http/index.ts";
export { researchBatchAdvancer, RESEARCH_BATCH_HANDLER } from "./research/handler.ts";
export {
  proposalsFromMarks,
  proposalsFromRejections,
  PROPOSAL_HANDLERS,
} from "./proposals/handler.ts";
export { proposeChanges, PROPOSAL_KINDS, type Proposal } from "./proposals/propose.ts";
export { newPersonWriter, NEW_PEOPLE_HANDLER } from "./new-people/handler.ts";
export { rejectAngle } from "./reject.ts";
