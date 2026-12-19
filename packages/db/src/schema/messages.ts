/**
 * Messages, templates and signatures (F-024, built by T-030).
 *
 * - `messages`: one row per email the workspace sent (and, from the inbound
 *   sync T-031, received), with the RFC 5322 Message-ID used for threading.
 *   The raw message is in R2 at `raw/<workspace>/<message>.eml`; rows keep
 *   only the headers the inbox needs, never a body. An outgoing message's
 *   idempotency key is unique in its workspace, so a retried send finds the
 *   message it already sent (AC-F024-1).
 * - `templates`: a workspace's message templates with named slots.
 * - `signatures`: plain-text signatures per mailbox, per member, or per
 *   member on one mailbox; `owner_key` makes each of those unique.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const DIRECTIONS = ["outbound", "inbound"] as const;
const PURPOSES = ["cold", "reply"] as const;
const STATUSES = ["sending", "sent", "failed", "received"] as const;
const TEMPLATE_PURPOSES = ["first_email", "follow_up", "reply"] as const;
export type MessageDirection = (typeof DIRECTIONS)[number];
export type MessagePurpose = (typeof PURPOSES)[number];
export type MessageStatus = (typeof STATUSES)[number];

export interface MessageAddresses {
  to: string[];
  cc: string[];
  /** An inbound message's Reply-To, when it named one (CR-139). */
  replyTo?: string[];
}

export const messages = sqliteTable(
  "messages",
  {
    ...scopeColumns(),
    /** A `msg_` id. */
    id: text("id").primaryKey(),
    mailboxId: text("mailbox_id").notNull(),
    direction: text("direction", { enum: DIRECTIONS }).notNull(),
    /** Outgoing only: a cold email (first email or sequence step) or a reply in a thread. */
    purpose: text("purpose", { enum: PURPOSES }),
    /** `sending` until the provider answers, then `sent` or `failed`; incoming mail is `received`. */
    status: text("status", { enum: STATUSES }).notNull(),
    /** Outgoing only: the caller's key; the same key never sends twice. */
    idempotencyKey: text("idempotency_key"),
    /** How many times sending was attempted. */
    attempts: integer("attempts").notNull(),
    /** The RFC 5322 Message-ID with its angle brackets. */
    rfcMessageId: text("rfc_message_id").notNull(),
    inReplyTo: text("in_reply_to"),
    references: text("references", { mode: "json" }).$type<string[]>().notNull(),
    providerMessageId: text("provider_message_id"),
    providerThreadId: text("provider_thread_id"),
    /** The thread it belongs to (the inbound sync's `thr_` ids), when matched. */
    threadId: text("thread_id"),
    templateId: text("template_id"),
    subject: text("subject").notNull(),
    fromAddress: text("from_address").notNull(),
    addresses: text("addresses", { mode: "json" }).$type<MessageAddresses>().notNull(),
    /** The R2 key of the raw message, once stored. */
    rawKey: text("raw_key"),
    sentAt: integer("sent_at"),
    /** The error code of the last failed attempt. */
    failureCode: text("failure_code"),
    /** Who asked for it: a user id, an agent id or `system`. */
    requestedBy: text("requested_by"),
  },
  (table) => [
    uniqueIndex("messages_workspace_idempotency").on(table.workspaceId, table.idempotencyKey),
    index("messages_workspace_rfc_message_id").on(table.workspaceId, table.rfcMessageId),
    index("messages_workspace_mailbox_created").on(
      table.workspaceId,
      table.mailboxId,
      table.createdAt,
    ),
    // A thread's messages, for the inbox and drafting (T-034, CR-050).
    index("messages_workspace_thread").on(table.workspaceId, table.threadId, table.sentAt),
  ],
);

export const templates = sqliteTable(
  "templates",
  {
    ...scopeColumns(),
    /** A `tpl_` id. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    purpose: text("purpose", { enum: TEMPLATE_PURPOSES }).notNull(),
    /** One line, with slots such as {{company}}. */
    subject: text("subject").notNull(),
    /** Plain text with slots such as {{first_name}} and {{ai:opener}}. */
    body: text("body").notNull(),
    /** BuildBase user id of who last saved it. */
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [index("templates_workspace_name").on(table.workspaceId, table.name)],
);

export const signatures = sqliteTable(
  "signatures",
  {
    ...scopeColumns(),
    /** A `sig_` id. */
    id: text("id").primaryKey(),
    /** The mailbox it signs for, or null for every mailbox of the member. */
    mailboxId: text("mailbox_id"),
    /** The member (BuildBase user id) it signs for, or null for everyone sending from the mailbox. */
    userId: text("user_id"),
    /** `<mailbox or *>:<user or *>`, unique in the workspace. */
    ownerKey: text("owner_key").notNull(),
    text: text("text").notNull(),
  },
  (table) => [uniqueIndex("signatures_workspace_owner").on(table.workspaceId, table.ownerKey)],
);
