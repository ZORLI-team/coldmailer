/**
 * The notifications (F-031) and the BuildBase notification event each one
 * is sent as. A person sets up these events once in the BuildBase console
 * (Notifications: an email template and push text using `title`, `message`
 * and `link`); everyone then chooses email and push for each in BuildBase's
 * preferences screen, which the app opens from the user menu (AC-F031-2).
 * `catalog.test.ts` keeps this list identical to `notification.sent`'s.
 */
export const NOTIFICATION_KINDS = Object.freeze([
  "reply_interested",
  "draft_needs_approval",
  "draft_needs_input",
  "draft_approval_reminder",
  "draft_approval_escalated",
  "mailbox_disconnected",
  "mailbox_paused",
  "domain_failed",
  "provider_app_broken",
  "system_alert",
  "research_finished",
  "follow_up_due",
  "tasks_late",
] as const);
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** The BuildBase notification event a notification is sent as: the same name. */
export function buildBaseEventOf(kind: NotificationKind): string {
  return kind;
}
