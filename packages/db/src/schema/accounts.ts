/**
 * Account memory (CR-124): what the workspace has told a company, shared by
 * everyone who may see the company.
 *
 * - `account_commitments`: prices quoted, discounts, terms, promises and
 *   next steps, each with what was said, to whom, when and the thread and
 *   message it came from. Extracted ones carry the mailbox they were sent
 *   from, so a private mailbox's commitments stay with those who may read
 *   it; `dedupe_key` makes extraction idempotent.
 * - `account_notes` and `account_note_versions`: free text about the
 *   account, every saved version kept with who saved it and when.
 * - `account_relationships`: who introduced whom, or who reports to whom,
 *   between two people at the company.
 * - `account_commitment_suggestions` (CR-131): commitments an agent read in
 *   a message we sent that the fixed rules missed, or that re-reading old
 *   mail found; kept apart, so drafts and the checker never read them,
 *   until a person keeps one (it becomes an `account_commitments` row) or
 *   dismisses it.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const COMMITMENT_KINDS = ["price", "discount", "term", "promise", "next_step"] as const;
const ACCOUNT_SOURCES = ["extracted", "manual"] as const;
const RELATIONSHIP_KINDS = ["introduced_by", "reports_to"] as const;
const SUGGESTION_STATUSES = ["suggested", "kept", "dismissed"] as const;
const SUGGESTION_ORIGINS = ["model", "reread", "agent"] as const;
export type CommitmentKind = (typeof COMMITMENT_KINDS)[number];
export type AccountSource = (typeof ACCOUNT_SOURCES)[number];
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];
/** A suggestion waits (`suggested`) until a person keeps or dismisses it (CR-131). */
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];
/** Who found it: re-reading old mail with today's rules, an agent (CR-186), or `model` for the built-in AI of before. */
export type SuggestionOrigin = (typeof SUGGESTION_ORIGINS)[number];

/** A term's measure: payment days (net 30), trial days, or contract length in months. */
/** `price_lock_months`: how long a price is held (CR-130). */
export type CommitmentTerm =
  "payment_days" | "trial_days" | "contract_months" | "price_lock_months";

/** What a commitment states, read so a draft can be compared with it; null for promises. */
export type CommitmentValue =
  | { type: "price"; currency: string; amount: number; period: string | null }
  | { type: "discount"; percent: number }
  | { type: "term"; term: CommitmentTerm; amount: number };

export const accountCommitments = sqliteTable(
  "account_commitments",
  {
    ...scopeColumns(),
    /** A `cmt_` id. */
    id: text("id").primaryKey(),
    companyId: text("company_id").notNull(),
    kind: text("kind", { enum: COMMITMENT_KINDS }).notNull(),
    /** What was said, as written. */
    text: text("text").notNull(),
    value: text("value", { mode: "json" }).$type<CommitmentValue | null>(),
    /** To whom: the person, and their address, lower case. */
    contactId: text("contact_id"),
    toAddress: text("to_address"),
    /** When it was said. */
    saidAt: integer("said_at").notNull(),
    threadId: text("thread_id"),
    messageId: text("message_id"),
    /** The mailbox it was sent from; null when a person or agent recorded it. */
    mailboxId: text("mailbox_id"),
    source: text("source", { enum: ACCOUNT_SOURCES }).notNull(),
    /** Who recorded or last changed it: a user id, an agent id or `system`. */
    changedBy: text("changed_by").notNull(),
    /** `<message>:<kind>:<value>` for extracted ones, the id otherwise. */
    dedupeKey: text("dedupe_key").notNull(),
  },
  (table) => [
    uniqueIndex("account_commitments_workspace_dedupe").on(table.workspaceId, table.dedupeKey),
    index("account_commitments_workspace_company").on(
      table.workspaceId,
      table.companyId,
      table.saidAt,
    ),
  ],
);

export const accountNotes = sqliteTable(
  "account_notes",
  {
    ...scopeColumns(),
    /** An `acn_` id. */
    id: text("id").primaryKey(),
    companyId: text("company_id").notNull(),
    text: text("text").notNull(),
    /** 1 when written, one more at each edit. */
    version: integer("version").notNull(),
    /** Who saved the current version. */
    changedBy: text("changed_by").notNull(),
  },
  (table) => [index("account_notes_workspace_company").on(table.workspaceId, table.companyId)],
);

export const accountNoteVersions = sqliteTable(
  "account_note_versions",
  {
    ...scopeColumns(),
    noteId: text("note_id").notNull(),
    version: integer("version").notNull(),
    text: text("text").notNull(),
    changedBy: text("changed_by").notNull(),
  },
  (table) => [
    uniqueIndex("account_note_versions_workspace_note_version").on(
      table.workspaceId,
      table.noteId,
      table.version,
    ),
  ],
);

export const accountRelationships = sqliteTable(
  "account_relationships",
  {
    ...scopeColumns(),
    /** A `rel_` id. */
    id: text("id").primaryKey(),
    companyId: text("company_id").notNull(),
    kind: text("kind", { enum: RELATIONSHIP_KINDS }).notNull(),
    /** The person introduced, or who reports. */
    contactId: text("contact_id").notNull(),
    /** Who introduced them, or whom they report to. */
    relatedContactId: text("related_contact_id").notNull(),
    threadId: text("thread_id"),
    /** The mailbox the introduction was read in; null when a person or agent recorded it. */
    mailboxId: text("mailbox_id"),
    source: text("source", { enum: ACCOUNT_SOURCES }).notNull(),
    changedBy: text("changed_by").notNull(),
  },
  (table) => [
    uniqueIndex("account_relationships_workspace_pair").on(
      table.workspaceId,
      table.contactId,
      table.kind,
      table.relatedContactId,
    ),
    index("account_relationships_workspace_company").on(table.workspaceId, table.companyId),
  ],
);

/**
 * Introductions by name only (CR-128): someone at the company named a
 * colleague ("talk to Raj, our CTO") whom no single contact there matches
 * yet. Kept until a contact with that name is there, then it becomes an
 * `introduced_by` relationship and the row is deleted.
 */
export const accountIntroductions = sqliteTable(
  "account_introductions",
  {
    ...scopeColumns(),
    companyId: text("company_id").notNull(),
    /** The name as written. */
    name: text("name").notNull(),
    /** The name in lower case with its spaces folded, to match contacts by. */
    nameKey: text("name_key").notNull(),
    /** The contact who named them. */
    introducedBy: text("introduced_by").notNull(),
    threadId: text("thread_id"),
    messageId: text("message_id"),
    /** The mailbox the introduction was read in, which the relationship will carry. */
    mailboxId: text("mailbox_id"),
  },
  (table) => [
    uniqueIndex("account_introductions_workspace_name").on(
      table.workspaceId,
      table.companyId,
      table.nameKey,
      table.introducedBy,
    ),
  ],
);

/**
 * Suggested commitments (CR-131): what an agent read in a message we sent
 * that the fixed rules did not ("the usual discount"), or what re-reading
 * old sent mail found. Drafting and the checker read `account_commitments`
 * only, so a suggestion counts once a person keeps it. A dismissed one is
 * kept (with who and when) so it is never suggested again and the
 * timeline can show it.
 */
export const accountCommitmentSuggestions = sqliteTable(
  "account_commitment_suggestions",
  {
    ...scopeColumns(),
    /** A `cms_` id. */
    id: text("id").primaryKey(),
    companyId: text("company_id").notNull(),
    kind: text("kind", { enum: COMMITMENT_KINDS }).notNull(),
    /** What was said, as written in the message. */
    text: text("text").notNull(),
    value: text("value", { mode: "json" }).$type<CommitmentValue | null>(),
    contactId: text("contact_id"),
    toAddress: text("to_address"),
    saidAt: integer("said_at").notNull(),
    threadId: text("thread_id"),
    messageId: text("message_id").notNull(),
    /** The mailbox it was sent from: only its readers see the suggestion. */
    mailboxId: text("mailbox_id").notNull(),
    origin: text("origin", { enum: SUGGESTION_ORIGINS }).notNull(),
    /** How it was read, for `agent` and `model`; null for `reread`. */
    promptVersion: text("prompt_version"),
    status: text("status", { enum: SUGGESTION_STATUSES }).notNull(),
    /** Who kept or dismissed it, and when; null while it waits. */
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
    /** The commitment it became, once kept. */
    commitmentId: text("commitment_id"),
    /** `<message>:<kind>:<words>`, so a message is never read into the same suggestion twice. */
    dedupeKey: text("dedupe_key").notNull(),
  },
  (table) => [
    uniqueIndex("account_commitment_suggestions_workspace_dedupe").on(
      table.workspaceId,
      table.dedupeKey,
    ),
    index("account_commitment_suggestions_workspace_company").on(
      table.workspaceId,
      table.companyId,
      table.status,
    ),
  ],
);
