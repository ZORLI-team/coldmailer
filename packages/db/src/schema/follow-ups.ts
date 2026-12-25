/**
 * Follow-ups (CR-139): a not-now reply that names a day asks for a
 * follow-up then (docs/REFERENCE.md, Triage). One row per thread, kept
 * instance-wide so the every-minute Cron Trigger finds the due ones across
 * workspaces; `follow_up.due` tells the mailbox's owner on the day, and the
 * row is removed. A row of the kind `quiet` (CR-196) waits for someone who
 * showed interest to answer us; `conversation.quiet` is told when they did not.
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const FOLLOW_UP_KINDS = ["not_now", "quiet"] as const;

export const followUps = sqliteTable(
  "follow_ups",
  {
    ...scopeColumns(),
    /** The `thr_` id of the thread to follow up; a newer not-now reply moves its day. */
    threadId: text("thread_id").primaryKey(),
    /** The workspace the thread belongs to (the row itself is instance-wide). */
    threadWorkspaceId: text("thread_workspace_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The `msg_` id of the reply that asked for it. */
    messageId: text("message_id").notNull(),
    contactId: text("contact_id"),
    kind: text("kind", { enum: FOLLOW_UP_KINDS }).notNull().default("not_now"),
    /** The day the reply named or, for `quiet`, the day to look again, `YYYY-MM-DD`. */
    dueOn: text("due_on").notNull(),
    /** When the owner is told (ms). */
    dueAt: integer("due_at").notNull(),
  },
  (table) => [index("follow_ups_workspace_due").on(table.workspaceId, table.dueAt)],
);
