/**
 * What went wrong with emails the workspace sent (CR-169): one row per
 * message, recipient and kind of problem, so a report read twice counts
 * once. The Domains screen counts them per sending domain, and the sequence
 * engine asks how many emails to one person soft bounced. A recipient is
 * named by their address hash only; deleting a person deletes their rows.
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const DELIVERY_PROBLEMS = ["bounced", "refused", "soft_bounced", "complained"] as const;
/**
 * `bounced`: the address does not work. `refused`: a spam filter or sender
 * rule turned the email down. `soft_bounced`: any other temporary failure.
 * `complained`: the person reported it as spam.
 */
export type DeliveryProblem = (typeof DELIVERY_PROBLEMS)[number];

export const deliveryProblems = sqliteTable(
  "delivery_problems",
  {
    ...scopeColumns(),
    /** `<message id>:<recipient hash>:<problem>`. */
    key: text("key").primaryKey(),
    /** The outgoing message (`msg_`), and the mailbox that sent it. */
    messageId: text("message_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The sending domain: the part of the sender's address after `@`, lower case. */
    domain: text("domain").notNull(),
    recipientHash: text("recipient_hash").notNull(),
    problem: text("problem", { enum: DELIVERY_PROBLEMS }).notNull(),
    /** The enhanced status code, such as 5.7.1, when the report gave one. */
    status: text("status"),
    occurredAt: integer("occurred_at").notNull(),
  },
  (table) => [
    index("delivery_problems_workspace_occurred").on(table.workspaceId, table.occurredAt),
    index("delivery_problems_workspace_recipient").on(table.workspaceId, table.recipientHash),
    index("delivery_problems_workspace_message").on(table.workspaceId, table.messageId),
  ],
);
