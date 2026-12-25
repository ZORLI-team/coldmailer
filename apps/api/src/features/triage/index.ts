/**
 * Triage (F-027): every message from outside is labelled once. On
 * `message.stored` header rules come first (bounces, automatic replies,
 * mail to the unsubscribe address), then a plain request to stop. Any other
 * reply is read by an agent of the workspace as a task (CR-185), or by a
 * person where agents do not read replies: its thread needs a look until
 * then. The row is in `triage_results`. For the features that follow:
 *
 * - the inbox (T-034, T-037) shows each thread's newest `triage_results`
 *   row (status, intent, summary) and lists `needs_review` threads as
 *   Needs a look;
 * - drafting (T-035) drafts on `triage.completed` when `reply` is `full` or
 *   `short`, reading questions and proposed times from the row's `details`
 *   (drafting context layer 8);
 * - notifications (T-038) tell the owner on `notify_owner`;
 * - the sequence engine (T-039) stops enrolments on `stop_company` and
 *   `stop_contact`, and pauses on `pause_contact` until `resumeOn`;
 * - prospects (T-047, T-050, T-053) close the contact on `close_contact`,
 *   schedule `follow_up` on `followUpOn`, and create the referred person
 *   from the row's `details.referral` on `create_referral`.
 *
 * Unsubscribe replies are suppressed here, account-wide (`suppressAddress`).
 */
export { cleanReply } from "./clean.ts";
export type { Decision } from "./decision.ts";
export { TRIAGE_ERRORS } from "./errors.ts";
export { triager, TRIAGE_HANDLERS } from "./handlers.ts";
export {
  CLASSIFIER_INTENTS,
  INTENT_TABLE,
  planFor,
  TRIAGE_ACTIONS,
  TRIAGE_INTENTS,
  type TriageAction,
  type TriageIntent,
} from "./intents.ts";
export { headerVerdict, isAutomatic } from "./rules.ts";
export { whoAskedToStop } from "./who-asked.ts";
export { triageMessage, type TriageDeps } from "./triage.ts";
