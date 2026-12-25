/**
 * Approving and sending replies (F-030, built by T-036).
 *
 * - `draft_approvals`: one row per approval of a draft, named by the `evt_`
 *   id of its `draft.approved` event. `state` is `pending` during the undo
 *   window (until `send_at`), `released` once the coordinator's timer let it
 *   go, then `sent` (with the message), `blocked` or `failed` (with the
 *   send's code), or `undone` (by whom, when) or `cancelled` (the prospect
 *   wrote again first). A draft has at most one live (`pending` or
 *   `released`) approval. Every sent reply keeps the approver, the times,
 *   the version sent, the newest version that was drafted (`drafted_version`)
 *   and the edited-versus-drafted difference (`diff`, words kept, added and
 *   removed; the bodies are in `draft_versions`, at most
 *   DRAFT_BODY_MAX_CHARACTERS each).
 * - `draft_reminders`: an instance-wide schedule (like the domain rechecks),
 *   one row per draft waiting for approval: when to remind its approver
 *   (APPROVAL_REMINDER_WORKING_HOURS) and when to tell admins
 *   (APPROVAL_ESCALATE_HOURS), and `due_at`, the earlier of the two left.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const STATES = ["pending", "released", "sent", "blocked", "failed", "undone", "cancelled"] as const;
export type DraftApprovalState = (typeof STATES)[number];

/** One run of words in the edited-versus-drafted difference. */
export interface DraftDiffPart {
  op: "same" | "added" | "removed";
  text: string;
}

export const draftApprovals = sqliteTable(
  "draft_approvals",
  {
    ...scopeColumns(),
    /** The `evt_` id of the approval's `draft.approved` event. */
    id: text("id").primaryKey(),
    draftId: text("draft_id").notNull(),
    threadId: text("thread_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The draft version approved, which is the one sent. */
    version: integer("version").notNull(),
    /** The newest version nobody of the team wrote, at or before it, or null when none. */
    draftedVersion: integer("drafted_version"),
    /** True when a person's edit is in the version sent. */
    edited: integer("edited", { mode: "boolean" }).notNull(),
    diff: text("diff", { mode: "json" }).$type<DraftDiffPart[]>().notNull(),
    state: text("state", { enum: STATES }).notNull(),
    approvedBy: text("approved_by").notNull(),
    approvedAt: integer("approved_at").notNull(),
    /** When the undo window closes (or a deferred send is due). */
    sendAt: integer("send_at").notNull(),
    undoneBy: text("undone_by"),
    undoneAt: integer("undone_at"),
    releasedAt: integer("released_at"),
    sentAt: integer("sent_at"),
    /** The sent message (`msg_`). */
    messageId: text("message_id"),
    /** The send's block or failure code. */
    outcomeCode: text("outcome_code"),
  },
  (table) => [
    index("draft_approvals_workspace_draft").on(table.workspaceId, table.draftId, table.approvedAt),
    uniqueIndex("draft_approvals_workspace_live")
      .on(table.workspaceId, table.draftId)
      .where(sql`${table.state} in ('pending', 'released')`),
  ],
);

export const draftReminders = sqliteTable(
  "draft_reminders",
  {
    ...scopeColumns(),
    draftId: text("draft_id").primaryKey(),
    /** The workspace the draft belongs to (the row itself is instance-wide). */
    draftWorkspaceId: text("draft_workspace_id").notNull(),
    /** When the draft started waiting for approval. */
    waitingSince: integer("waiting_since").notNull(),
    /** When to remind the approver; null once reminded. */
    remindAt: integer("remind_at"),
    /** When to tell admins; null once told. */
    escalateAt: integer("escalate_at"),
    dueAt: integer("due_at").notNull(),
    /** Runs in a row that failed on this row; it is dropped after RETRY_DELAYS_SECONDS of them. */
    failures: integer("failures").notNull().default(0),
  },
  (table) => [index("draft_reminders_workspace_due").on(table.workspaceId, table.dueAt)],
);
