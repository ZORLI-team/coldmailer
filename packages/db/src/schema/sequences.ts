/**
 * Sequences and enrolments (F-032, built by T-039).
 *
 * - `sequences`: a workspace's multi-step sequence. `version` is its current
 *   version; an edit writes the steps of the next version and moves it, so
 *   enrolments keep the version they started with (AC-F032-4).
 * - `sequence_steps`: the steps of one version, in `position` order (1 is
 *   the first email). `delay_days` is the wait after the step before; a
 *   follow-up without a subject replies in the first email's thread.
 * - `enrollments`: one contact moving through one sequence version, run by
 *   one SequenceWorkflow (its instance id is the enrolment's id). The row is
 *   the truth the Workflow reads before every step: its status, why it
 *   paused or stopped, how many steps were sent, and the thread's headers.
 *   `replies_seen_at` is when replies were last accounted for: a message
 *   from outside in the enrolment's thread stored after it holds the next
 *   step until triage says what to do.
 * - `sequence_addresses`: instance-wide rows (workspace_id null) naming each
 *   enrolment by its address hash, so a suppression, which holds in every
 *   workspace, finds the enrolments to stop (AC-F023-3).
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { stageColumn, scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const STATUSES = ["active", "paused", "stopped", "completed"] as const;
const PAUSE_REASONS = ["reply", "out_of_office", "mailbox_removed", "sending_blocked"] as const;
export type EnrollmentStatus = (typeof STATUSES)[number];
export type EnrollmentPauseReason = (typeof PAUSE_REASONS)[number];

/** Slot values for the steps' templates: `data` from the contact, `ai` from the angle writer. */
export interface EnrollmentValues {
  data: Record<string, string | null>;
  ai: Record<string, string | null>;
}

export const sequences = sqliteTable(
  "sequences",
  {
    ...scopeColumns(),
    /** A `seq_` id. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** The current version: new enrolments use its steps. */
    version: integer("version").notNull(),
    /** BuildBase user ids of who created it and who saved the current version. */
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    /** When a person archived it (CR-123, FLOW-9): hidden from lists; null while in use. */
    archivedAt: integer("archived_at"),
  },
  (table) => [index("sequences_workspace_id").on(table.workspaceId, table.id)],
);

export const sequenceSteps = sqliteTable(
  "sequence_steps",
  {
    ...scopeColumns(),
    sequenceId: text("sequence_id").notNull(),
    version: integer("version").notNull(),
    /** 1 for the first email, then each follow-up. */
    position: integer("position").notNull(),
    /** Days to wait after the step before (0 for the first email). */
    delayDays: integer("delay_days").notNull(),
    /** The subject template; null for a follow-up that replies in the thread. */
    subject: text("subject"),
    /** The body template, plain text with slots. */
    body: text("body").notNull(),
  },
  (table) => [
    uniqueIndex("sequence_steps_workspace_sequence_version_position").on(
      table.workspaceId,
      table.sequenceId,
      table.version,
      table.position,
    ),
  ],
);

export const enrollments = sqliteTable(
  "enrollments",
  {
    ...scopeColumns(),
    /** An `enr_` id, also the SequenceWorkflow instance id. */
    id: text("id").primaryKey(),
    sequenceId: text("sequence_id").notNull(),
    sequenceVersion: integer("sequence_version").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The contact's address, trimmed and lower case, and its SHA-256 hash. */
    address: text("address").notNull(),
    addressHash: text("address_hash").notNull(),
    /** The contact's name as the To header carries it. */
    name: text("name"),
    /** The company's domain (the address's, unless it is a personal mail domain). */
    companyDomain: text("company_domain"),
    contactId: text("contact_id"),
    companyId: text("company_id"),
    /** The prospect's IANA time zone, for the send window. */
    timeZone: text("time_zone").notNull(),
    values: text("slot_values", { mode: "json" }).$type<EnrollmentValues>().notNull(),
    status: text("status", { enum: STATUSES }).notNull(),
    pauseReason: text("pause_reason", { enum: PAUSE_REASONS }),
    /** When an out-of-office pause ends. */
    resumeAt: integer("resume_at"),
    /** Why it stopped (the reasons of `enrollment.stopped`). */
    stopReason: text("stop_reason"),
    stepsSent: integer("steps_sent").notNull(),
    lastSentAt: integer("last_sent_at"),
    /** The first email's `msg_` id: the thread it opened has it as origin. */
    firstMessageId: text("first_message_id"),
    threadSubject: text("thread_subject"),
    /** Every Message-ID the enrolment sent, oldest first, for In-Reply-To and References. */
    rfcMessageIds: text("rfc_message_ids", { mode: "json" }).$type<string[]>().notNull(),
    providerThreadId: text("provider_thread_id"),
    repliesSeenAt: integer("replies_seen_at").notNull(),
    /** Tries of the current step that the provider or pacing turned back. */
    sendAttempts: integer("send_attempts").notNull(),
    /** BuildBase user id of who enrolled the contact; their signature is used. */
    enrolledBy: text("enrolled_by").notNull(),
    /** When it stopped or completed. */
    endedAt: integer("ended_at"),
    // Only of someone in no list of people, on the newest enrolment of their address (CR-230).
    ...stageColumn(),
  },
  (table) => [
    index("enrollments_workspace_sequence").on(table.workspaceId, table.sequenceId, table.id),
    index("enrollments_workspace_sequence_status").on(
      table.workspaceId,
      table.sequenceId,
      table.status,
      table.id,
    ),
    index("enrollments_workspace_address").on(table.workspaceId, table.address),
    // One running or waiting enrolment per address, whatever races (CR-123, DATA-1).
    uniqueIndex("enrollments_workspace_live_address")
      .on(table.workspaceId, table.address)
      .where(sql`${table.status} in ('active', 'paused')`),
    index("enrollments_workspace_company").on(table.workspaceId, table.companyDomain),
    // Whether a company is being emailed, by its record (CR-229).
    index("enrollments_workspace_company_id").on(table.workspaceId, table.companyId),
    index("enrollments_workspace_first_message").on(table.workspaceId, table.firstMessageId),
    // Someone's enrolments, whatever address they had then (CR-204).
    index("enrollments_workspace_contact").on(table.workspaceId, table.contactId),
    index("enrollments_workspace_mailbox").on(table.workspaceId, table.mailboxId, table.status),
    index("enrollments_workspace_status").on(table.workspaceId, table.status, table.id),
    index("enrollments_workspace_stage")
      .on(table.workspaceId, table.stage, table.id)
      .where(sql`stage is not null`),
  ],
);

export const sequenceAddresses = sqliteTable(
  "sequence_addresses",
  {
    ...scopeColumns(),
    addressHash: text("address_hash").notNull(),
    /** The enrolment's workspace and id. */
    enrollmentWorkspaceId: text("enrollment_workspace_id").notNull(),
    enrollmentId: text("enrollment_id").primaryKey(),
  },
  (table) => [index("sequence_addresses_workspace_hash").on(table.workspaceId, table.addressHash)],
);
