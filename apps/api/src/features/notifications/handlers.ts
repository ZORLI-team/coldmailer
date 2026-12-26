/**
 * The notification handlers (F-031), registered in
 * `src/events/handlers/index.ts`. Each turns one event into a notification
 * (`reply-notices.ts`, `mailbox-notices.ts`) and delivers it
 * (`deliver.ts`). They read and send; their only writes are the
 * `notification.sent` events the runtime commits with the processed mark.
 * BuildBase being unavailable retries the event; delivery marks keep a
 * retry from telling anyone twice. A later feature (research, T-048)
 * adds its own with `notificationHandler`.
 */
import type { EventEnvelope } from "@ce/core/events";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { deliver, type Notification } from "./deliver.ts";
import { workerDeps, type NotifyDepsSource } from "./deps.ts";
import {
  domainFailed,
  mailboxDisconnected,
  mailboxPaused,
  mailboxSignedOut,
  providerAppBroken,
  systemAlert,
} from "./mailbox-notices.ts";
import {
  approvalEscalated,
  approvalReminded,
  draftCreated,
  followUpDue,
  interestedReply,
  workLate,
  workUnattended,
} from "./reply-notices.ts";

export type NotificationBuilder = (
  event: EventEnvelope,
  context: HandlerContext,
) => Promise<Notification | null> | Notification | null;

export const NOTIFICATION_HANDLERS = Object.freeze({
  interested: "notifications.reply_interested",
  drafts: "notifications.draft_waiting",
  reminded: "notifications.approval_reminded",
  escalated: "notifications.approval_escalated",
  disconnected: "notifications.mailbox_disconnected",
  signedOut: "notifications.mailbox_signed_out",
  paused: "notifications.mailbox_paused",
  domain: "notifications.domain_failed",
  providerApp: "notifications.provider_app_broken",
  alert: "notifications.system_alert",
  followUp: "notifications.follow_up_due",
  late: "notifications.tasks_late",
  unattended: "notifications.tasks_unattended",
});

/** A handler that sends what `build` makes of the event (nothing when it answers null). */
export function notificationHandler(
  name: string,
  build: NotificationBuilder,
  source: NotifyDepsSource = workerDeps,
): EventHandler {
  return Object.freeze({
    name,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const notification = await build(event, context);
      if (notification === null) return;
      const deps = await source(context.logger);
      await deliver({ event, context, deps, handler: name }, notification);
    },
  } satisfies EventHandler);
}

const H = NOTIFICATION_HANDLERS;

export const interestedNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.interested, interestedReply, source);
export const draftNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.drafts, draftCreated, source);
export const reminderNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.reminded, approvalReminded, source);
export const escalationNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.escalated, approvalEscalated, source);
export const disconnectNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.disconnected, mailboxDisconnected, source);
export const signedOutNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.signedOut, mailboxSignedOut, source);
export const pauseNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.paused, mailboxPaused, source);
export const domainNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.domain, domainFailed, source);
export const providerAppNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.providerApp, providerAppBroken, source);
export const alertNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.alert, systemAlert, source);
export const followUpNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.followUp, followUpDue, source);
export const lateNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.late, workLate, source);
export const unattendedNotifier = (source?: NotifyDepsSource) =>
  notificationHandler(H.unattended, workUnattended, source);
