/**
 * Threads and the inbound sync's position (F-025, built by T-031).
 *
 * - `threads`: one conversation in one mailbox, started by the workspace (a
 *   cold email or a reply it sent) or by a known contact writing first. Its
 *   messages are `messages` rows with its `thr_` id. `origin_message_id` is
 *   the message that opened it and is unique in the workspace, so two paths
 *   that thread the same message at once end with one thread. `subject_key`
 *   is the subject without reply and forward prefixes, lower case, for the
 *   sender-plus-subject rule.
 * - `thread_participants`: the outside addresses of each thread (senders and
 *   recipients other than the mailbox itself), lower case. A known contact
 *   is an address that takes part in one of the workspace's threads; the
 *   address index answers that and the sender-plus-subject rule.
 * - `mailbox_syncs`: where each mailbox's reading stands: the adapter's
 *   opaque cursor and, for Gmail push, the watch's expiry and renewal time.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const STARTERS = ["us", "them"] as const;
const PARTICIPANT_ROLES = ["from", "to", "cc"] as const;
export type ThreadStarter = (typeof STARTERS)[number];
export type ThreadParticipantRole = (typeof PARTICIPANT_ROLES)[number];

export const threads = sqliteTable(
  "threads",
  {
    ...scopeColumns(),
    /** A `thr_` id. */
    id: text("id").primaryKey(),
    mailboxId: text("mailbox_id").notNull(),
    /** The `msg_` id of the message that opened the thread. */
    originMessageId: text("origin_message_id").notNull(),
    startedBy: text("started_by", { enum: STARTERS }).notNull(),
    /** The opening message's subject, as written. */
    subject: text("subject").notNull(),
    /** The subject without Re:, Fwd: and the like, lower case. */
    subjectKey: text("subject_key").notNull(),
    /** The provider's thread (Gmail), when it has one. */
    providerThreadId: text("provider_thread_id"),
    /** The contact and company the thread is about, when the directory knows them. */
    contactId: text("contact_id"),
    companyId: text("company_id"),
    lastMessageAt: integer("last_message_at").notNull(),
    /** The newest message from outside, or null while only the workspace wrote. */
    lastInboundAt: integer("last_inbound_at"),
    /**
     * Who works the thread, in a shared mailbox (CR-139, AC-F030-1): a member's
     * BuildBase user id, or null for nobody. They may approve its drafts.
     */
    assignedTo: text("assigned_to"),
    assignedAt: integer("assigned_at"),
  },
  (table) => [
    uniqueIndex("threads_workspace_origin").on(table.workspaceId, table.originMessageId),
    index("threads_workspace_mailbox_provider_thread").on(
      table.workspaceId,
      table.mailboxId,
      table.providerThreadId,
    ),
    index("threads_workspace_mailbox_subject").on(
      table.workspaceId,
      table.mailboxId,
      table.subjectKey,
    ),
    index("threads_workspace_mailbox_last_message").on(
      table.workspaceId,
      table.mailboxId,
      table.lastMessageAt,
    ),
    // A company's threads: the account page, its timeline and data rights (CR-139).
    index("threads_workspace_company").on(table.workspaceId, table.companyId, table.lastMessageAt),
    // A person's threads: whether they answered, and data rights (CR-229).
    index("threads_workspace_contact").on(table.workspaceId, table.contactId),
  ],
);

export const threadParticipants = sqliteTable(
  "thread_participants",
  {
    ...scopeColumns(),
    threadId: text("thread_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The address, lower case. */
    address: text("address").notNull(),
    /** How the address first appeared in the thread. */
    role: text("role", { enum: PARTICIPANT_ROLES }).notNull(),
  },
  (table) => [
    uniqueIndex("thread_participants_workspace_thread_address").on(
      table.workspaceId,
      table.threadId,
      table.address,
    ),
    index("thread_participants_workspace_address").on(table.workspaceId, table.address),
  ],
);

export const mailboxSyncs = sqliteTable(
  "mailbox_syncs",
  {
    ...scopeColumns(),
    mailboxId: text("mailbox_id").primaryKey(),
    /** The adapter's cursor: read from here next time. */
    cursor: text("cursor").notNull(),
    /** When the mailbox was last read, and last re-read after an expired cursor. */
    lastReadAt: integer("last_read_at").notNull(),
    lastResyncAt: integer("last_resync_at"),
    /** Gmail push: when the watch ends and when it is renewed. */
    watchExpiresAt: integer("watch_expires_at"),
    watchRenewAt: integer("watch_renew_at"),
    /** Since when every run has failed, and the last failure's code; null while runs succeed. */
    failingSince: integer("failing_since"),
    lastErrorCode: text("last_error_code"),
    /** The provider id of a message that failed to store, and how many runs it failed. */
    heldMessageId: text("held_message_id"),
    heldAttempts: integer("held_attempts").notNull().default(0),
  },
  (table) => [index("mailbox_syncs_workspace").on(table.workspaceId, table.mailboxId)],
);
