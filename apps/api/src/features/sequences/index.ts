/**
 * The sequence engine (F-032): versioned sequences, enrolments, and one
 * SequenceWorkflow per enrolment (`src/workflows/sequence/`) that waits for
 * the step delay and the send window, checks, and sends each step with
 * `send()`, stopping the moment a reply, bounce or unsubscribe lands. For
 * the features that follow: campaigns (T-053) enrol through `enrol`;
 * screens (T-040) use the routes; results (T-054) read the enrolment events
 * and the steps' idempotency keys `<enrolment>:<position>`.
 */
export { companyDomainOf } from "./company.ts";
export { createSequence, saveVersion, sequenceDefinition, type StepInput } from "./definitions.ts";
export { workerDeps, type SequenceBindings, type SequenceDeps } from "./deps.ts";
export { enrol, type EnrolContext, type EnrolRequest } from "./enrol.ts";
export { checkEnrollment, type CheckResult, type EngineContext } from "./engine.ts";
export { SEQUENCE_ERRORS } from "./errors.ts";
export { PAUSE_REASONS, STOP_REASONS, type PauseReason, type StopReason } from "./events.ts";
export { bounceStopper } from "./bounce-stop.ts";
export { replyHolder, SEQUENCE_HANDLERS, triageApplier } from "./handlers.ts";
export { mailboxRemover, suppressionStopper, workspaceArchiver } from "./stop-handlers.ts";
export { enrollmentRoutes, sequenceRoutes, setSequenceRunsFactory } from "./http/index.ts";
export { sequenceRunParamsSchema, WAKE_EVENT, workflowRuns, type SequenceRuns } from "./runs.ts";
export {
  completeFooter,
  sendingPaused,
  sendWindowOf,
  SEQUENCE_SETTINGS_SECTIONS,
  workspaceFooter,
} from "./settings.ts";
export { stepsOf } from "./store.ts";
export { delayOf, dueAt, turnOf } from "./turn.ts";
export { nextWindowOpening, type SendWindow } from "./window.ts";
export { assertFooterFor, campaignSubject, enrollmentCampaign } from "./campaign.ts";
