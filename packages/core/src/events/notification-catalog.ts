/**
 * Notification events (F-031, built by T-038), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. One
 * `notification.sent` per recipient and channel: which notification, to whom
 * (a BuildBase user id, or the workspace's Slack channel), and what BuildBase
 * or Slack answered. Never the message's words. Subject: the subject of the
 * event that caused it.
 */
import { z } from "zod";
import { defineEvent } from "./define.ts";
import { DATA_RIGHTS_EVENTS } from "./data-rights-catalog.ts";
import { IMPORT_EVENTS } from "./import-catalog.ts";
import { MEETING_EVENTS } from "./meeting-catalog.ts";
import { WEBHOOK_EVENTS } from "./webhook-catalog.ts";
import { TASK_EVENTS } from "../tasks/events.ts";

/** The notifications the product sends; each is a BuildBase notification event of the same name. */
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

/** BuildBase sends email and push by each person's preferences; `slack` is only on events from before CR-147. */
export const NOTIFICATION_CHANNELS = Object.freeze(["buildbase", "slack"] as const);

export const NOTIFICATION_EVENTS = Object.freeze({
  /**
   * A notification went out, or was refused. `recipientId` is the person's
   * BuildBase user id (null for Slack). `sent` is false when BuildBase
   * resolved nobody or Slack refused; `email` and `push` are the channels
   * BuildBase used after the person's preferences; `reason` is BuildBase's
   * or Slack's short code when nothing was sent.
   */
  notificationSent: defineEvent(
    "notification.sent",
    1,
    z.strictObject({
      notification: z.enum(NOTIFICATION_KINDS),
      channel: z.enum(NOTIFICATION_CHANNELS),
      recipientId: z.string().min(1).nullable(),
      sent: z.boolean(),
      email: z.boolean(),
      push: z.boolean(),
      reason: z
        .string()
        .regex(/^[a-z][a-z0-9_]*$/)
        .nullable(),
    }),
  ),
  // F-048 (T-061): outgoing webhook deliveries that ended.
  ...WEBHOOK_EVENTS,
  ...MEETING_EVENTS,
  // F-052 (T-065): workspace exports and deleted people.
  ...DATA_RIGHTS_EVENTS,
  ...IMPORT_EVENTS,
  // Tasks the workspace's agents do (CR-185).
  ...TASK_EVENTS,
});
