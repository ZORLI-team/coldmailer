/**
 * The review queue and calibration (F-041, built by T-052).
 *
 * - `angle_reviews`: a person's decision on one contact's angle (one
 *   contact and research run): approved, with whether they edited the first
 *   email's slot texts and the enrolment it started, or rejected with a
 *   reason from a fixed list. Results (T-054) read approvals and edits per
 *   persona version and angle (AC-F041-3); the slot texts as approved stay
 *   here, at most ANGLE_SLOT_MAX_CHARACTERS each, like an angle's.
 * - `calibrations`: a persona's latest calibration: the sample of at most
 *   CALIBRATION_SAMPLE_SIZE companies researched for one of its versions.
 * - `calibration_marks`: a person's fit or not-fit mark on a company for a
 *   persona (one per persona and company; a new mark replaces it).
 * - `persona_proposals`: the persona changes worked out from the marks and
 *   the review rejections (AC-F041-2), keyed by what they change, open until
 *   a person applies or dismisses one.
 * - `research_batches` (CR-121): one request to research a persona's
 *   companies beyond calibration. Its id is the `evt_` id of its
 *   `research.batch_requested` event; `items` lists every company the
 *   request named or picked, in order, each `queued`, `started` (with the
 *   run's `cor_` id) or `skipped` (with why). At most
 *   RESEARCH_BATCH_CONCURRENCY of its runs go at once; the batch is
 *   `running` until every item is started and finished, or `stopped` (no
 *   credits, the workspace archived, a person stopped it). `revision` grows
 *   with each change, so two writers never undo each other's.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const angleReviews = sqliteTable(
  "angle_reviews",
  {
    ...scopeColumns(),
    /** The angle reviewed: its contact (`ct_`) and research run (`cor_`). */
    contactId: text("contact_id").notNull(),
    runId: text("run_id").notNull(),
    companyId: text("company_id").notNull(),
    personaId: text("persona_id").notNull(),
    personaVersion: integer("persona_version").notNull(),
    decision: text("decision", { enum: ["approved", "rejected"] }).notNull(),
    /** Why it was rejected (`angle.rejected`'s reasons), or null. */
    reason: text("reason"),
    /** Whether a slot text was changed before approval. */
    edited: integer("edited", { mode: "boolean" }).notNull(),
    /** The AI slot texts as approved, or null when rejected. */
    slots: text("slots", { mode: "json" }).$type<Record<string, string>>(),
    sequenceId: text("sequence_id"),
    mailboxId: text("mailbox_id"),
    enrollmentId: text("enrollment_id"),
    /** The group it was approved with, without being read itself (CR-185), or null. */
    groupId: text("group_id"),
    /** Approved by the workspace's checklist, unread by a person (CR-241). */
    automatic: integer("automatic", { mode: "boolean" }).notNull().default(false),
    reviewedBy: text("reviewed_by").notNull(),
    reviewedAt: integer("reviewed_at").notNull(),
  },
  (table) => [
    uniqueIndex("angle_reviews_workspace_contact_run").on(
      table.workspaceId,
      table.contactId,
      table.runId,
    ),
    index("angle_reviews_workspace_persona_reviewed").on(
      table.workspaceId,
      table.personaId,
      table.reviewedAt,
    ),
    // The approval an enrolment came from, read as its emails are counted (CR-229).
    index("angle_reviews_workspace_enrollment").on(table.workspaceId, table.enrollmentId),
    // What was approved automatically, newest first (CR-241).
    index("angle_reviews_workspace_automatic").on(
      table.workspaceId,
      table.automatic,
      table.reviewedAt,
    ),
  ],
);

export const calibrations = sqliteTable(
  "calibrations",
  {
    ...scopeColumns(),
    personaId: text("persona_id").notNull(),
    personaVersion: integer("persona_version").notNull(),
    /** The sample's `co_` ids, in the order they were picked. */
    companyIds: text("company_ids", { mode: "json" }).$type<string[]>().notNull(),
    startedBy: text("started_by").notNull(),
    startedAt: integer("started_at").notNull(),
  },
  (table) => [uniqueIndex("calibrations_workspace_persona").on(table.workspaceId, table.personaId)],
);

export const calibrationMarks = sqliteTable(
  "calibration_marks",
  {
    ...scopeColumns(),
    personaId: text("persona_id").notNull(),
    companyId: text("company_id").notNull(),
    /** The persona version the company was marked against. */
    personaVersion: integer("persona_version").notNull(),
    mark: text("mark", { enum: ["fit", "not_fit"] }).notNull(),
    markedBy: text("marked_by").notNull(),
    markedAt: integer("marked_at").notNull(),
  },
  (table) => [
    uniqueIndex("calibration_marks_workspace_persona_company").on(
      table.workspaceId,
      table.personaId,
      table.companyId,
    ),
    index("calibration_marks_workspace_persona_marked").on(
      table.workspaceId,
      table.personaId,
      table.markedAt,
    ),
  ],
);

/** What a proposal changes: one value of one persona part, or the fit threshold. */
export interface PersonaProposalChange {
  kind: string;
  /** The value added or removed (a keyword, title, place) or the new number. */
  value: string | number;
}

export const personaProposals = sqliteTable(
  "persona_proposals",
  {
    ...scopeColumns(),
    personaId: text("persona_id").notNull(),
    /** `<kind>:<value>`, so the same change is one row however often it is worked out. */
    key: text("key").notNull(),
    change: text("change", { mode: "json" }).$type<PersonaProposalChange>().notNull(),
    /** How many marks or rejections support it. */
    signals: integer("signals").notNull(),
    /** The persona version it was worked out against. */
    basedOnVersion: integer("based_on_version").notNull(),
    status: text("status", { enum: ["open", "applied", "dismissed"] }).notNull(),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
  },
  (table) => [
    uniqueIndex("persona_proposals_workspace_persona_key").on(
      table.workspaceId,
      table.personaId,
      table.key,
    ),
  ],
);

/** One company of a research batch and where it stands. */
export interface ResearchBatchItem {
  companyId: string;
  state: "queued" | "started" | "skipped";
  /** The run started for it (`cor_`), once started. */
  runId: string | null;
  /** Why it was skipped (`not_found`, `do_not_contact`, `running`, `researched`, ...), or null. */
  reason: string | null;
  /**
   * How its run ended, with why it failed or its research is thin (CR-179):
   * saved here because the company's brief moves on to later runs. Missing
   * while the run goes, and in batches from before it.
   */
  ended?: { outcome: "researched" | "failed"; reason: string | null };
}

export const researchBatches = sqliteTable(
  "research_batches",
  {
    ...scopeColumns(),
    /** The `evt_` id of the batch's `research.batch_requested` event. */
    id: text("id").primaryKey(),
    personaId: text("persona_id").notNull(),
    personaVersion: integer("persona_version").notNull(),
    /** The request's correlation id; every run the batch starts carries it. */
    correlationId: text("correlation_id").notNull(),
    status: text("status", { enum: ["running", "finished", "stopped"] }).notNull(),
    /** Why it stopped (`no_credits`, `workspace_archived`, `stopped_by_person`), or null. */
    stopReason: text("stop_reason"),
    items: text("items", { mode: "json" }).$type<ResearchBatchItem[]>().notNull(),
    revision: integer("revision").notNull(),
    /** BuildBase user id of who asked for it. */
    requestedBy: text("requested_by").notNull(),
    finishedAt: integer("finished_at"),
    /** Goes on with the next companies until none waits (CR-233), its `items` being those at hand. */
    untilDone: integer("until_done", { mode: "boolean" }).notNull().default(false),
    /** How many companies it started and skipped before those in `items`. */
    startedBefore: integer("started_before").notNull().default(0),
    skippedBefore: integer("skipped_before").notNull().default(0),
  },
  (table) => [
    index("research_batches_workspace_persona_created").on(
      table.workspaceId,
      table.personaId,
      table.createdAt,
    ),
    index("research_batches_workspace_correlation").on(table.workspaceId, table.correlationId),
  ],
);
