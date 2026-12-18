/**
 * The unified inbox (F-028, built by T-034).
 *
 * - `inbox_threads`: the inbox's index of threads, one row per thread, kept
 *   by the inbox's event handlers from `threads`, `messages`,
 *   `thread_participants` and `triage_results` inside each handler's batch.
 *   The thread list is one query over it (AC-F028-1): visible mailboxes,
 *   newest activity first, keyset paging on (last_activity_at, thread_id).
 * - `thread_counters`: per mailbox, how many threads each filter of the
 *   inbox holds (`all`, `needs_reply`, `needs_review`, and one per intent),
 *   changed by the same handlers as the threads move (AC-F028-2).
 * - `saved_views`: a member's named filters.
 * - `inbox_search_documents`: one row per message for search (AC-F028-3).
 *   Its `seq` is the rowid of the message's entry in the FTS5 index
 *   `inbox_search` (subject, sender, recipients, body), which the migration
 *   creates with triggers: inserting a row indexes it, and the body is then
 *   cleared, so the message's text lives in the index and R2 only.
 */
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const DIRECTIONS = ["outbound", "inbound"] as const;
const TRIAGE_STATUSES = ["completed", "needs_review"] as const;

export interface SavedViewFilters {
  /** My inbox, Team or All (docs/REFERENCE.md, Visibility). */
  view: "mine" | "team" | "all";
  mailboxId: string | null;
  /** `all`, `needs_reply`, `needs_review` or an intent. */
  filter: string;
  /** Search text with its operators, or null. */
  query: string | null;
}

export const inboxThreads = sqliteTable(
  "inbox_threads",
  {
    ...scopeColumns(),
    /** The `thr_` id of the thread. */
    threadId: text("thread_id").primaryKey(),
    mailboxId: text("mailbox_id").notNull(),
    subject: text("subject").notNull(),
    /** The thread's outside addresses, lower case. */
    participants: text("participants", { mode: "json" }).$type<string[]>().notNull(),
    contactId: text("contact_id"),
    companyId: text("company_id"),
    /** The newest message's time; the list's order. */
    lastActivityAt: integer("last_activity_at").notNull(),
    lastInboundAt: integer("last_inbound_at"),
    /** Who wrote last, and which message that was. */
    lastDirection: text("last_direction", { enum: DIRECTIONS }),
    latestMessageId: text("latest_message_id"),
    /** Sent and received messages; 0 until the first one is indexed. */
    messageCount: integer("message_count").notNull(),
    /** The newest triage label of the thread. */
    intent: text("intent"),
    triageStatus: text("triage_status", { enum: TRIAGE_STATUSES }),
    /** They wrote last and their intent asks for a reply (or is not known yet). */
    needsReply: integer("needs_reply", { mode: "boolean" }).notNull(),
    /** The thread's assignee, copied from `threads` (CR-139). */
    assignedTo: text("assigned_to"),
  },
  (table) => [
    index("inbox_threads_workspace_activity").on(
      table.workspaceId,
      table.lastActivityAt,
      table.threadId,
    ),
    index("inbox_threads_workspace_mailbox_activity").on(
      table.workspaceId,
      table.mailboxId,
      table.lastActivityAt,
      table.threadId,
    ),
    // Assigned to me (CR-139).
    index("inbox_threads_workspace_assignee").on(
      table.workspaceId,
      table.assignedTo,
      table.lastActivityAt,
    ),
    // The inbox's `company:` filter and a company's threads (CR-139).
    index("inbox_threads_workspace_company").on(
      table.workspaceId,
      table.companyId,
      table.lastActivityAt,
    ),
  ],
);

export const threadCounters = sqliteTable(
  "thread_counters",
  {
    ...scopeColumns(),
    mailboxId: text("mailbox_id").notNull(),
    /** `all`, `needs_reply`, `needs_review`, or an intent. */
    counter: text("counter").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [
    uniqueIndex("thread_counters_workspace_mailbox_counter").on(
      table.workspaceId,
      table.mailboxId,
      table.counter,
    ),
  ],
);

export const savedViews = sqliteTable(
  "saved_views",
  {
    ...scopeColumns(),
    /** The member's BuildBase user id. */
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    filters: text("filters", { mode: "json" }).$type<SavedViewFilters>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.userId, table.name] })],
);

export const inboxSearchDocuments = sqliteTable(
  "inbox_search_documents",
  {
    ...scopeColumns(),
    /** The rowid of the message's entry in `inbox_search`. */
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    messageId: text("message_id").notNull(),
    threadId: text("thread_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    subject: text("subject").notNull(),
    /** The sender's address and name, lower case. */
    sender: text("sender").notNull(),
    /** The To and Cc addresses, lower case. */
    recipients: text("recipients").notNull(),
    /** The cleaned text, indexed on insert and then cleared by the migration's trigger. */
    body: text("body").notNull(),
  },
  (table) => [
    uniqueIndex("inbox_search_documents_workspace_message").on(table.workspaceId, table.messageId),
    index("inbox_search_documents_workspace_thread").on(table.workspaceId, table.threadId),
  ],
);
