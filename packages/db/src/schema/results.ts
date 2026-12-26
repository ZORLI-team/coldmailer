/**
 * Results (F-043, built by T-054): reply rates worked out from events
 * (`enrollment.started`, `angle.approved`, `message.sent`,
 * `triage.completed`, `unsubscribe.received`, `bounce.detected`), never from open tracking.
 *
 * - `result_enrollments`: one row per enrolment, with what its rates are
 *   grouped by (campaign, persona, the approved angle and the agent that
 *   wrote it) and how it ended up: replied, positive, unsubscribed,
 *   bounced, the step and mailbox the reply answered, and the thread.
 * - `result_sends`: one row per cold email sent by a sequence step (the
 *   step's idempotency key `<enrolment>:<position>`), with its mailbox and
 *   sending domain and the enrolment's groups.
 * - `result_drafts`: one row per draft a person approved: a reply draft
 *   sent (`reply`, keyed `<draft>:<version>`) or a researched first email
 *   (`first_email`, keyed `<contact>:<run>`), with the agent that wrote it
 *   and whether a person edited it.
 * - `result_counts`: counters per UTC day, campaign (`*` for all, `none`
 *   for sends outside campaigns), dimension (`total`, `persona`, `angle`,
 *   `why_now`, `subject`, `step`, `mailbox`, `model`, `domain`) and key, kept by the handlers in
 *   the same batch as the rows above; the results API reads only these.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

const DRAFT_KINDS = ["reply", "first_email"] as const;
export type ResultDraftKind = (typeof DRAFT_KINDS)[number];

export const resultEnrollments = sqliteTable(
  "result_enrollments",
  {
    ...scopeColumns(),
    /** The `enr_` id. */
    enrollmentId: text("enrollment_id").primaryKey(),
    sequenceId: text("sequence_id").notNull(),
    campaignId: text("campaign_id"),
    personaId: text("persona_id"),
    contactId: text("contact_id"),
    companyId: text("company_id"),
    /** The approved angle's use case, folded (the group key), as written, and its model. */
    angleKey: text("angle_key"),
    angleLabel: text("angle_label"),
    angleModel: text("angle_model"),
    /** Why the approved email was written then (CR-189); null for one that does not say. */
    whyNow: text("why_now"),
    /** The first email's subject line, folded (the group key) and as written; set when it is sent (CR-163). */
    subjectKey: text("subject_key"),
    subjectLabel: text("subject_label"),
    /** The thread a reply came in. */
    threadId: text("thread_id"),
    replied: integer("replied", { mode: "boolean" }).notNull(),
    positive: integer("positive", { mode: "boolean" }).notNull(),
    unsubscribed: integer("unsubscribed", { mode: "boolean" }).notNull(),
    /** The latest intent of the reply that set the flags, and that reply's `msg_` id. */
    intent: text("intent"),
    labelMessageId: text("label_message_id"),
    /** The step (position) and mailbox of the last email sent before the reply. */
    replyPosition: integer("reply_position"),
    replyMailboxId: text("reply_mailbox_id"),
    repliedAt: integer("replied_at"),
    unsubscribedAt: integer("unsubscribed_at"),
    /** The step and mailbox the unsubscribe counts toward (CR-210). */
    unsubscribePosition: integer("unsubscribe_position"),
    unsubscribeMailboxId: text("unsubscribe_mailbox_id"),
    /** Whether an email to the address failed for good, the step and mailbox it was, and when. */
    bounced: integer("bounced", { mode: "boolean" }).notNull().default(false),
    bouncePosition: integer("bounce_position"),
    bounceMailboxId: text("bounce_mailbox_id"),
    bouncedAt: integer("bounced_at"),
    /**
     * The meeting (`mtg_` id) the enrolment is credited with, when it was booked, and the step and
     * mailbox of the last email sent before it (CR-158); null when none is booked.
     */
    meetingId: text("meeting_id"),
    meetingAt: integer("meeting_at"),
    meetingPosition: integer("meeting_position"),
    meetingMailboxId: text("meeting_mailbox_id"),
    /** When its first cold email went: replies and unsubscribes count on that day (CR-139). */
    firstSentAt: integer("first_sent_at"),
    enrolledAt: integer("enrolled_at").notNull(),
  },
  (table) => [
    index("result_enrollments_workspace_enrollment").on(table.workspaceId, table.enrollmentId),
    index("result_enrollments_workspace_replied").on(table.workspaceId, table.repliedAt),
    index("result_enrollments_workspace_unsubscribed").on(table.workspaceId, table.unsubscribedAt),
    index("result_enrollments_workspace_bounced").on(table.workspaceId, table.bouncedAt),
    index("result_enrollments_workspace_meeting").on(table.workspaceId, table.meetingAt),
  ],
);

export const resultSends = sqliteTable(
  "result_sends",
  {
    ...scopeColumns(),
    /** The `msg_` id of the cold email. */
    messageId: text("message_id").primaryKey(),
    enrollmentId: text("enrollment_id").notNull(),
    position: integer("position").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The sending domain: the part of the mailbox's address after `@`, lower case. */
    domain: text("domain").notNull(),
    campaignId: text("campaign_id"),
    personaId: text("persona_id"),
    angleKey: text("angle_key"),
    angleModel: text("angle_model"),
    whyNow: text("why_now"),
    subjectKey: text("subject_key"),
    sentAt: integer("sent_at").notNull(),
  },
  (table) => [
    index("result_sends_workspace_sent").on(table.workspaceId, table.sentAt),
    index("result_sends_workspace_persona_sent").on(
      table.workspaceId,
      table.personaId,
      table.sentAt,
      table.messageId,
    ),
    index("result_sends_workspace_enrollment").on(table.workspaceId, table.enrollmentId),
  ],
);

export const resultDrafts = sqliteTable(
  "result_drafts",
  {
    ...scopeColumns(),
    /** `<draft>:<version>` for a reply, `<contact>:<run>` for a first email. */
    key: text("key").notNull(),
    kind: text("kind", { enum: DRAFT_KINDS }).notNull(),
    /** `<provider>/<model>` of the version a person approved (or edited from). */
    modelKey: text("model_key").notNull(),
    edited: integer("edited", { mode: "boolean" }).notNull(),
    threadId: text("thread_id"),
    enrollmentId: text("enrollment_id"),
    mailboxId: text("mailbox_id"),
    campaignId: text("campaign_id"),
    /** When the reply was sent, or the first email approved. */
    at: integer("at").notNull(),
  },
  (table) => [
    uniqueIndex("result_drafts_workspace_key").on(table.workspaceId, table.key),
    index("result_drafts_workspace_at").on(table.workspaceId, table.at),
  ],
);

export const resultCounts = sqliteTable(
  "result_counts",
  {
    ...scopeColumns(),
    /** `*` for every campaign, `none` for sends outside a campaign, else the `cmp_` id. */
    campaign: text("campaign").notNull(),
    /** The UTC day, `YYYY-MM-DD`. */
    day: text("day").notNull(),
    dimension: text("dimension").notNull(),
    key: text("key").notNull(),
    /** A label kept with the key when nothing else names it (an angle's use case). */
    label: text("label"),
    sent: integer("sent").notNull(),
    /** Enrolments whose first cold email went that day: what reply rates divide by (CR-139). */
    contacted: integer("contacted").notNull().default(0),
    replied: integer("replied").notNull(),
    positive: integer("positive").notNull(),
    unsubscribed: integer("unsubscribed").notNull(),
    /** Enrolments an email of which failed for good (a hard bounce). */
    bounced: integer("bounced").notNull().default(0),
    /** Enrolments whose contact, or a colleague, has a meeting booked (CR-158). */
    meetings: integer("meetings").notNull().default(0),
    drafts: integer("drafts").notNull(),
    unedited: integer("unedited").notNull(),
  },
  (table) => [
    uniqueIndex("result_counts_workspace_campaign_day_key").on(
      table.workspaceId,
      table.campaign,
      table.day,
      table.dimension,
      table.key,
    ),
  ],
);
