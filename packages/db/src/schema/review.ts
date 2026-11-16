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
