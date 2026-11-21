/**
 * Approving and sending replies (F-030): a person who may approve a draft
 * (`access.ts`: the private mailbox's owner; in a shared one its owner,
 * admins and reviewers) approves, edits, rewrites or discards it. Approval
 * stores the approver, the times and the edited-versus-drafted difference,
 * and the mailbox's coordinator holds the reply for UNDO_WINDOW_SECONDS
 * (`hold/`); undo gives it back. When the window closes the reply is sent
 * in the prospect's thread with `send()` under `<draft id>:<version>`.
 * Drafts waiting for approval are reminded after
 * APPROVAL_REMINDER_WORKING_HOURS and escalated after APPROVAL_ESCALATE_HOURS
 * (`draft.approval_reminded`, `draft.approval_escalated`). For the features
 * that follow:
 *
 * - the inbox screens (T-037) read `GET /v1/drafts?threadId=`, show the
 *   current text, failed checks and difference, and call the actions;
 * - notifications (T-038) deliver `draft.approval_reminded` to the approver
 *   and `draft.approval_escalated` to admins.
 */
export {
  authorizeApproval,
  DRAFTS_APPROVE,
  DRAFTS_APPROVE_SHARED,
  mayApprove,
  type Approver,
} from "./access.ts";
export { approveDraft, undoApproval, type ApprovalContext } from "./approve.ts";
export { discardDraft, editDraft } from "./changes.ts";
export { wordDiff } from "./diff.ts";
export { APPROVAL_ERRORS } from "./errors.ts";
export { DISCARD_REASONS } from "./events.ts";
export { APPROVAL_HANDLERS, reminderStarter, replyHolder, replySender } from "./handlers.ts";
export { draftRoutes } from "./http/index.ts";
export { remindApprovers, reminderTimes } from "./reminders.ts";
export { sendReleased } from "./send-reply.ts";
export { addWorkingHours } from "./working-hours.ts";
