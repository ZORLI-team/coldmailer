/**
 * Triage (F-027, built by T-033): one row per message from outside, saying
 * what it is and what was done about it.
 *
 * - `status` is `completed` when the header rules, an agent or a person
 *   labelled it, and `needs_review` while the thread is labelled Needs a
 *   look and a person must pick.
 * - `intent` is the label; `source` says who labelled it. `confidence`, and
 *   the source `model`, are only on rows from before CR-186.
 * - `summary` and `details` are the agent's short reading of the reply
 *   (questions, proposed times, return date, referral, follow-up date,
 *   language), for the inbox and drafting. The reply's text stays in R2.
 */
import { index, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const STATUSES = ["completed", "needs_review"] as const;
const SOURCES = ["rules", "model", "person", "agent"] as const;
export type TriageStatus = (typeof STATUSES)[number];
export type TriageSource = (typeof SOURCES)[number];

export interface TriageReferral {
  name: string | null;
  email: string | null;
}

export interface TriageDetails {
  questions: string[];
  proposedTimes: string[];
  /** `YYYY-MM-DD`, or null. */
  returnDate: string | null;
  referral: TriageReferral | null;
  followUpDate: string | null;
  /** BCP 47 language tag of the reply, such as `en` or `de`. */
  language: string | null;
  /** They ask to see, try or get something, such as a demo; absent when nobody looked for it. */
  wantsToSee?: boolean;
}

export const triageResults = sqliteTable(
  "triage_results",
  {
    ...scopeColumns(),
    /** The `msg_` id of the triaged message. */
    messageId: text("message_id").primaryKey(),
    threadId: text("thread_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    status: text("status", { enum: STATUSES }).notNull(),
    intent: text("intent"),
    confidence: real("confidence"),
    source: text("source", { enum: SOURCES }),
    /** Who is to pick: an agent (`agent`) or a person (`person`). Earlier rows hold `low_confidence`, `invalid_output`, `no_model` or `spend_cap`, from before CR-186. */
    reviewReason: text("review_reason"),
    summary: text("summary"),
    details: text("details", { mode: "json" }).$type<TriageDetails>(),
    /** The actions the intent asked for, as `triage.completed` carried them. */
    actions: text("actions", { mode: "json" }).$type<string[]>().notNull(),
    /** Only on rows from before CR-186: the version of the prompt that labelled them. */
    promptVersion: text("prompt_version"),
  },
  (table) => [
    index("triage_results_workspace_thread").on(table.workspaceId, table.threadId, table.createdAt),
    index("triage_results_workspace_status").on(table.workspaceId, table.status, table.createdAt),
  ],
);
