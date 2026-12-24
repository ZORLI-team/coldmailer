/**
 * Fit scores (F-038, built by T-049): where each company stands for the
 * persona version its last research run for that persona read for.
 *
 * - `fit_scores`: one row per company and persona (CR-139: a second
 *   persona no longer replaces the first one's fit), rewritten by each of that
 *   persona's research runs that scores it: `accepted` or `rejected` against the persona's threshold, or
 *   `unscored` when no score could be given (thin research waits for a
 *   person, or the model could not answer). `source` says who decided: a
 *   hard rule (`rule` names it; no score), the model (its 0 to 100 score and
 *   one-line reason), or a person who moved a rejected company back
 *   (AC-F038-3): it is then `accepted` with `source` `person`, and keeps the
 *   reason and score it was rejected with, plus who moved it and when. An
 *   agent's research (CR-185) has `source` `answers`: its checked answers
 *   decided, and a score orders the companies that fit.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const fitScores = sqliteTable(
  "fit_scores",
  {
    ...scopeColumns(),
    /** The `co_` id of the company. One row per company and persona. */
    companyId: text("company_id").notNull(),
    personaId: text("persona_id").notNull(),
    personaVersion: integer("persona_version").notNull(),
    /** The research run (`cor_` id) that scored it. */
    runId: text("run_id").notNull(),
    status: text("status", { enum: ["accepted", "rejected", "unscored"] }).notNull(),
    source: text("source", { enum: ["rules", "model", "person", "answers"] }).notNull(),
    /** The model's 0 to 100 score, or null when a rule decided or none was given. */
    score: integer("score"),
    /** The persona version's threshold when it was scored. */
    threshold: integer("threshold").notNull(),
    /** The hard rule that rejected it (`size`, `region`, `disqualifier`, `signal`, `must_have`), or null. */
    rule: text("rule"),
    /** One plain line: the rule's or the model's reason, or why it is unscored. */
    reason: text("reason").notNull(),
    model: text("model"),
    provider: text("provider"),
    promptVersion: text("prompt_version"),
    /** SHA-256 of what decided a model score (CR-178); a run with the same one keeps the score. */
    inputsHash: text("inputs_hash"),
    scoredAt: integer("scored_at").notNull(),
    /** BuildBase user id of the person who moved it back, and when; null otherwise. */
    movedBackBy: text("moved_back_by"),
    movedBackAt: integer("moved_back_at"),
  },
  (table) => [
    uniqueIndex("fit_scores_workspace_company_persona").on(
      table.workspaceId,
      table.companyId,
      table.personaId,
    ),
    index("fit_scores_workspace_status_company").on(
      table.workspaceId,
      table.status,
      table.companyId,
    ),
  ],
);
