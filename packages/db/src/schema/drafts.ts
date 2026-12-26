/**
 * Reply drafts (F-029, built by T-035).
 *
 * - `drafts`: one reply being prepared in a thread, answering the prospect's
 *   newest message (`message_id`, received at `basis_at`; one answer, one
 *   holding reply and one nudge for each). `status` follows docs/REFERENCE.md, Approval: `drafting`
 *   while a draft is (re)written, `needs_input` when its checks failed
 *   (`status_reason`), `needs_approval` when every
 *   check passed; approval (T-036) moves it on to `approved`, `sending`,
 *   `sent` or `discarded`. `version` is the current `draft_versions` row (0
 *   while there is none). A new message from the prospect moves a waiting
 *   draft back to `drafting` (`outdated_at`) until it is redrafted.
 * - `draft_versions`: every version written, kept for the audit and the
 *   edited-versus-drafted difference: the body, what it
 *   states with which sources, the checks that failed, the
 *   instruction of a rewrite, who wrote it and how. A draft body
 *   is at most DRAFT_BODY_MAX_CHARACTERS; the prospect's mail stays in R2.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const STATUSES = [
  "drafting",
  "needs_input",
  "needs_approval",
  "approved",
  "sending",
  "sent",
  "discarded",
] as const;
const REPLY_MODES = ["full", "short"] as const;
const VERSION_STATUSES = ["passed", "failed"] as const;
export type DraftStatus = (typeof STATUSES)[number];
export type DraftReplyMode = (typeof REPLY_MODES)[number];
export type DraftVersionStatus = (typeof VERSION_STATUSES)[number];

/** A claim the draft makes and the context labels it cites (E evidence, M message, F offer fact). */
export interface DraftClaim {
  text: string;
  about: "prospect" | "product";
  sources: string[];
}

/** How the draft handles one of the prospect's questions (Q labels of the triage layer). */
export interface DraftQuestion {
  id: string;
  answered: boolean;
  sourceLayer: string | null;
}

/** What a draft states and cites, beside the body. */
export interface DraftAnswerDetails {
  language: string | null;
  nextStep: string;
  questions: DraftQuestion[];
  claims: DraftClaim[];
  unanswerable: string[];
  /** The stored ids behind the cited labels, such as `{ "E1": "evidence id" }`. */
  sources: Record<string, string>;
}

export const drafts = sqliteTable(
  "drafts",
  {
    ...scopeColumns(),
    /** A `drf_` id. */
    id: text("id").primaryKey(),
    threadId: text("thread_id").notNull(),
    mailboxId: text("mailbox_id").notNull(),
    /** The prospect's message it answers (`msg_`). */
    messageId: text("message_id").notNull(),
    /** When that message arrived (epoch ms): a newer one outdates the draft. */
    basisAt: integer("basis_at").notNull(),
    contactId: text("contact_id"),
    companyId: text("company_id"),
    intent: text("intent").notNull(),
    replyMode: text("reply_mode", { enum: REPLY_MODES }).notNull(),
    status: text("status", { enum: STATUSES }).notNull(),
    /** Why it needs input (`check_failed`; earlier rows also `invalid_output`, `no_model`, `spend_cap`) or was discarded. */
    statusReason: text("status_reason"),
    version: integer("version").notNull(),
    /** The check codes the current version failed. */
    failedChecks: text("failed_checks", { mode: "json" }).$type<string[]>().notNull(),
    outdatedAt: integer("outdated_at"),
    /** The short text that goes out first when the answer takes long (CR-185); the answer is a draft of its own. */
    isHolding: integer("is_holding", { mode: "boolean" }).notNull().default(false),
    /** The one short message to someone who went quiet after our answer (CR-196), beside the answer. */
    isNudge: integer("is_nudge", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("drafts_workspace_message_kind").on(
      table.workspaceId,
      table.messageId,
      table.isHolding,
      table.isNudge,
    ),
    index("drafts_workspace_thread").on(table.workspaceId, table.threadId, table.status),
    index("drafts_workspace_status_updated").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
      table.id,
    ),
  ],
);

export const draftVersions = sqliteTable(
  "draft_versions",
  {
    ...scopeColumns(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    draftId: text("draft_id").notNull(),
    version: integer("version").notNull(),
    /** Which try of one drafting run it was: 1, or 2 after a failed check. */
    attempt: integer("attempt").notNull(),
    status: text("status", { enum: VERSION_STATUSES }).notNull(),
    body: text("body").notNull(),
    details: text("details", { mode: "json" }).$type<DraftAnswerDetails>().notNull(),
    failedChecks: text("failed_checks", { mode: "json" }).$type<string[]>().notNull(),
    /** The context trims applied, in order (`memory`, `thread`, `company`, `offer`). */
    trims: text("trims", { mode: "json" }).$type<string[]>().notNull(),
    /** A person's rewrite instruction, or null. */
    instruction: text("instruction"),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    /** Who asked for it: `system` (triage), or the member who asked for a rewrite. */
    requestedBy: text("requested_by").notNull(),
  },
  (table) => [
    uniqueIndex("draft_versions_workspace_draft_version").on(
      table.workspaceId,
      table.draftId,
      table.version,
    ),
  ],
);
