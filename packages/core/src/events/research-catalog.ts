/**
 * Research events (F-037, built by T-048), spread into `MAIL_EVENT_CATALOG`
 * by `catalog.ts`, which is at its line limit. One research run reads one
 * company's pages for one persona version; its `runId` is the run's own
 * `cor_` id (its Workflow instance). Payloads carry ids, counts and reasons,
 * never a page's words. Subject: `company:<id>`. Topic: `research`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** Why research was thin (AC-F037-4): the site blocked us, or too little was read or quoted. */
export const RESEARCH_THIN_REASONS = Object.freeze([
  /** robots.txt keeps us off the pages research would read. */
  "blocked_by_robots",
  /** The site refused us (401, 403, 429, 451), with fetch and Browser Run. */
  "blocked",
  /** No page could be read (no answer, errors, not HTML). */
  "unreachable",
  /** The pages read hold less than RESEARCH_THIN_TEXT_MIN_CHARACTERS of text. */
  "little_text",
  /** No snippet the model quoted appears in the stored pages. */
  "no_evidence",
] as const);

/** Why a run ended without a brief. */
export const RESEARCH_FAILURE_REASONS = Object.freeze([
  /** The workspace was archived; its runs stop (AC-F012-2). */
  "workspace_archived",
  /** The model's answer failed validation twice, or no model can be reached. */
  "model_failed",
  /** The Workflow could not be started. */
  "not_started",
  /** The company or the persona version is gone. */
  "not_found",
  /** Anything else, after the Workflow's retries. */
  "error",
  /** Hosted mode: the workspace had no credits left for the next step (F-050). */
  "no_credits",
] as const);

const run = {
  companyId: idSchema("co"),
  personaId: idSchema("prs"),
  personaVersion: z.number().int().positive(),
  runId: idSchema("cor"),
};
const count = z.number().int().nonnegative();

export const RESEARCH_EVENTS = Object.freeze({
  /** A research run started for a company. */
  researchStarted: defineEvent("research.started", 1, z.strictObject(run), { topic: "research" }),
  /**
   * A run saved its brief and evidence. `thin` research (with its reason)
   * is flagged for review; `pagesRead` counts cached and fetched pages,
   * `evidence` the snippets kept.
   */
  researchCompleted: defineEvent(
    "research.completed",
    1,
    z.strictObject({
      ...run,
      thin: z.boolean(),
      thinReason: z.enum(RESEARCH_THIN_REASONS).nullable(),
      pagesRead: count,
      evidence: count,
    }),
    { topic: "research" },
  ),
  /** A run ended without a brief. */
  researchFailed: defineEvent(
    "research.failed",
    1,
    z.strictObject({ ...run, reason: z.enum(RESEARCH_FAILURE_REASONS) }),
    { topic: "research" },
  ),
});
