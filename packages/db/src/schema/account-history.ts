/**
 * Account history (CR-133): what a company's timeline could not show from
 * the live rows, because they are gone or overwritten. Append-only, written
 * in the same batch as the change it records:
 *
 * - a commitment, note, relationship or pending introduction removed, with
 *   what it said (`detail`), who removed it and when, and the mailbox and
 *   thread it came from, so the timeline keeps it from readers who could
 *   not read it before;
 * - each change of a company's or contact's attribute value: the value
 *   before and after (null when it was not set, or was cleared).
 *
 * `contact_id`, `related_contact_id`, `to_address`, `name_key` and
 * `entity_id` name the people a row is about, so erasing a person deletes
 * their rows too. The row id is an internal sequence: history rows are
 * never addressed from outside.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { CommitmentKind, RelationshipKind } from "./accounts.ts";
import type { AttributeValue } from "./attributes.ts";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const HISTORY_KINDS = [
  "commitment_removed",
  "note_removed",
  "relationship_removed",
  "introduction_removed",
  "attribute_changed",
] as const;
export type AccountHistoryKind = (typeof HISTORY_KINDS)[number];

/** What a removed entry said, by kind; null for an attribute change. */
export type AccountHistoryDetail =
  | { readonly kind: CommitmentKind; readonly text: string; readonly saidAt: number }
  | { readonly text: string; readonly version: number }
  | { readonly kind: RelationshipKind }
  | { readonly name: string };

export const accountHistory = sqliteTable(
  "account_history",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    ...scopeColumns(),
    /** The company whose timeline shows it; null for a contact at no company. */
    companyId: text("company_id"),
    kind: text("kind", { enum: HISTORY_KINDS }).notNull(),
    /** What changed: the commitment, note or relationship id, `<introducer>:<name key>`, or the attribute id. */
    subjectId: text("subject_id").notNull(),
    /** For an attribute: the company or contact it is set on. */
    entityId: text("entity_id"),
    /** The person it was said to, the person a relationship is about, or who named someone. */
    contactId: text("contact_id"),
    relatedContactId: text("related_contact_id"),
    toAddress: text("to_address"),
    nameKey: text("name_key"),
    threadId: text("thread_id"),
    /** The mailbox it came from; null for a person's or agent's entry. */
    mailboxId: text("mailbox_id"),
    detail: text("detail", { mode: "json" }).$type<AccountHistoryDetail | null>(),
    beforeValue: text("before_value", { mode: "json" }).$type<AttributeValue | null>(),
    afterValue: text("after_value", { mode: "json" }).$type<AttributeValue | null>(),
    /** Who changed it: a user id, an agent id or `system`; and when (Unix ms). */
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
    /** A removal is recorded once (`<kind>:<subject>:<when it was made>`); a change, each time. */
    dedupeKey: text("dedupe_key").notNull(),
  },
  (table) => [
    uniqueIndex("account_history_workspace_dedupe").on(table.workspaceId, table.dedupeKey),
    index("account_history_workspace_company").on(
      table.workspaceId,
      table.companyId,
      table.changedAt,
    ),
  ],
);
