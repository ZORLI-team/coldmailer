/**
 * Placement tests (CR-252): one email a mailbox sent to other mailboxes of
 * the workspace, and where each copy landed. `placement_checks`
 * (instance-scoped, workspace_id null) says when a test's copies are next
 * looked for, so the job finds due tests across workspaces. Only where the
 * copies are is kept, with the subject; the text is not.
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

/**
 * `waiting`: not found yet. `inbox`, `tab`, `spam`, `elsewhere`: where it was
 * found. `missing`: not found in time. `unread`: the mailbox could not be read.
 */
export type PlacementResult =
  "waiting" | "inbox" | "tab" | "spam" | "elsewhere" | "missing" | "unread";

export interface StoredPlacementCopy {
  /** The mailbox the copy went to, and its address then. */
  mailboxId: string;
  address: string;
  /** It is on the sending mailbox's own domain, whose mail is often let through. */
  sameDomain: boolean;
  result: PlacementResult;
  /** When it was found, or given up on; null while waiting. */
  resultAt: number | null;
}

export const placementTests = sqliteTable(
  "placement_tests",
  {
    ...scopeColumns(),
    /** A `plt_` id. */
    id: text("id").primaryKey(),
    /** The mailbox that sent it. */
    mailboxId: text("mailbox_id").notNull(),
    /** The Message-ID the copies are looked for by, with its angle brackets. */
    rfcMessageId: text("rfc_message_id").notNull(),
    subject: text("subject").notNull(),
    /** BuildBase user id of who asked for it. */
    startedBy: text("started_by").notNull(),
    sentAt: integer("sent_at").notNull(),
    copies: text("copies", { mode: "json" }).$type<StoredPlacementCopy[]>().notNull(),
  },
  (table) => [
    index("placement_tests_workspace_mailbox_sent").on(
      table.workspaceId,
      table.mailboxId,
      table.sentAt,
    ),
  ],
);

/** When each unfinished test is next looked at, kept under the instance for the job. */
export const placementChecks = sqliteTable(
  "placement_checks",
  {
    ...scopeColumns(),
    testId: text("test_id").primaryKey(),
    /** The workspace the test belongs to. */
    testWorkspaceId: text("test_workspace_id").notNull(),
    dueAt: integer("due_at").notNull(),
  },
  (table) => [index("placement_checks_workspace_due").on(table.workspaceId, table.dueAt)],
);
