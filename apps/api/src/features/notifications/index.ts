/**
 * Notifications (F-031, built by T-038). Outreach moments reach people
 * through BuildBase notification events, which send email and push by each
 * person's preferences (BuildBase's preferences screen, opened from the
 * app's user menu: AC-F031-2), plus an optional Slack incoming webhook per
 * workspace (AC-F031-3). Emits `notification.sent` per recipient and channel.
 *
 * | Event | Notification (BuildBase event) | Who |
 * | --- | --- | --- |
 * | `triage.completed` with `notify_owner` | `reply_interested` (+ Slack, shared mailboxes) | the mailbox's owner |
 * | `draft.created` (not a person's rewrite) | `draft_needs_approval`, `draft_needs_input` | the mailbox's owner |
 * | `draft.approval_reminded` | `draft_approval_reminder` | the approver |
 * | `draft.approval_escalated` | `draft_approval_escalated` | the workspace's admins |
 * | `credential.revoked` | `mailbox_disconnected` | the mailbox's owner |
 * | `mailbox.paused` (bounce rate) | `mailbox_paused` | the mailbox's owner |
 * | `domain.failed` | `domain_failed` | the owners of its mailboxes |
 * | `provider_app.broken` | `provider_app_broken` | the admins (an instance app: the instance admins) |
 * | `alert.raised` | `system_alert` | the instance admins |
 *
 * Where nobody owns the mailbox, the workspace's admins are told. A
 * research task (T-048) adds `research_finished` with `notificationHandler`.
 *
 * Setting up BuildBase (once, by a person): in the BuildBase console's
 * Notifications, add each event above by its name, with an email template
 * and push text that use `title`, `message` and `link` (a path in the app).
 * An event not set up there is answered "not sent" and recorded so.
 */
export { deliver, NOTIFICATION_SENT, type Audience, type Notification } from "./deliver.ts";
export { notifyDepsFor, workerDeps, type NotifyDeps, type NotifyDepsSource } from "./deps.ts";
export {
  alertNotifier,
  disconnectNotifier,
  domainNotifier,
  draftNotifier,
  escalationNotifier,
  interestedNotifier,
  NOTIFICATION_HANDLERS,
  notificationHandler,
  pauseNotifier,
  providerAppNotifier,
  reminderNotifier,
  followUpNotifier,
  type NotificationBuilder,
} from "./handlers.ts";
export { notificationRoutes } from "./http/index.ts";
export {
  buildBaseEventOf,
  NOTIFICATION_KINDS,
  SLACK_KINDS,
  type NotificationKind,
} from "./kinds.ts";
