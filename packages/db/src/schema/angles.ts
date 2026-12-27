/**
 * Angles (F-040, built by T-051): what the first email to one contact says
 * and why, written by the angle writer from one research run.
 *
 * - `angles`: one row per contact and research run (the run's `cor_` id),
 *   so the angle a contact was enrolled with stays readable after the next
 *   run. It holds the use case and the pain hypothesis, the first-email
 *   template whose AI slots it fills and the text of each slot, the first
 *   email as the prospect would read it (data slots filled, no signature;
 *   at most FIRST_EMAIL_MAX_WORDS words, so it stays in D1 like a reply
 *   draft's body), and the numbered claims with the stored ids and the
 *   exact snippets behind them (`<company>/research/<run>/evidence/<rank>`
 *   for evidence, the offer's fact ids for the product). `ready` angles
 *   passed every code check; `flagged` ones wait for a person, with the
 *   checks they fail.
 *
 * `edited_*` (CR-163): the slot texts someone put in place of the writer's
 * before a decision, who did and when. `slots` stays what the writer wrote,
 * so an approval still records whether the email was edited.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

/** One stored snippet a claim rests on: the context label, the stored id and the quoted words. */
export interface AngleSource {
  label: string;
  /** The evidence's or offer fact's stored id. */
  id: string;
  quote: string;
}

/** One numbered claim of the first email. */
export interface AngleClaim {
  text: string;
  about: "prospect" | "product";
  sources: AngleSource[];
}

/** A check the last try failed, with a plain detail for the reviewer. */
export interface AngleCheckFailure {
  check: string;
  detail: string;
}

/** The first-email template whose slots the angle fills. */
export interface AngleTemplate {
  subject: string;
  body: string;
  /** The slots of the follow-ups written with it (CR-197); left out when there are none. */
  followUps?: readonly string[];
}

export const angles = sqliteTable(
  "angles",
  {
    ...scopeColumns(),
    /** The `ct_` id of the contact the angle is written for. */
    contactId: text("contact_id").notNull(),
    companyId: text("company_id").notNull(),
    /** The research run (`cor_` id) whose evidence it cites. */
    runId: text("run_id").notNull(),
    personaId: text("persona_id").notNull(),
    personaVersion: integer("persona_version").notNull(),
    /** The offer (`ofr_` id) and version it sells, or null when the persona names none. */
    offerId: text("offer_id"),
    offerVersion: integer("offer_version"),
    status: text("status", { enum: ["ready", "flagged"] }).notNull(),
    /** Why it is flagged (`check_failed`; earlier rows also `invalid_output`, `spend_cap`, `no_model`), or null. */
    reason: text("reason"),
    /** The use case and the pain hypothesis; null when nobody wrote it. */
    useCase: text("use_case"),
    pain: text("pain"),
    /** Why to write now, a key of FIRST_EMAIL_REASONS, and what speaks against it (CR-189); null before it. */
    whyNow: text("why_now"),
    doubt: text("doubt"),
    template: text("template", { mode: "json" }).$type<AngleTemplate>().notNull(),
    /** The text of each AI slot, by slot name. */
    slots: text("slots", { mode: "json" }).$type<Record<string, string>>().notNull(),
    /** The first email's subject and body as rendered, or null when it could not be. */
    subject: text("subject"),
    body: text("body"),
    claims: text("claims", { mode: "json" }).$type<AngleClaim[]>().notNull(),
    /** The checks the last try failed; empty for a ready angle. */
    failedChecks: text("failed_checks", { mode: "json" }).$type<AngleCheckFailure[]>().notNull(),
    /** What each try failed, in order (CR-173); null for an angle from before. */
    attemptChecks: text("attempt_checks", { mode: "json" }).$type<AngleCheckFailure[][]>(),
    /** 1; earlier rows also 2 (a second try) or 0 (nothing was written). */
    attempts: integer("attempts").notNull(),
    model: text("model"),
    provider: text("provider"),
    promptVersion: text("prompt_version"),
    writtenAt: integer("written_at").notNull(),
    /** Every AI slot's text as edited while it waits for approval, or null when no one has. */
    editedSlots: text("edited_slots", { mode: "json" }).$type<Record<string, string>>(),
    /** The member it was edited as, and whether their agent wrote it. */
    editedBy: text("edited_by"),
    editedByAgent: integer("edited_by_agent", { mode: "boolean" }),
    editedAt: integer("edited_at"),
    /** The error code that kept it from being approved automatically, so a person decides (CR-241), or null. */
    autoRefused: text("auto_refused"),
  },
  (table) => [
    uniqueIndex("angles_workspace_contact_run").on(table.workspaceId, table.contactId, table.runId),
    index("angles_workspace_contact_written").on(
      table.workspaceId,
      table.contactId,
      table.writtenAt,
    ),
    index("angles_workspace_company").on(table.workspaceId, table.companyId),
    index("angles_workspace_status_written").on(table.workspaceId, table.status, table.writtenAt),
  ],
);
