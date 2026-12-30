/**
 * Research (F-037, built by T-048): what one company's pages say, for one
 * persona version, with the quotes that back it.
 *
 * - `research_briefs`: one row per company and persona (each persona reads
 *   the site for its own kinds of page, so one persona's run never replaces
 *   another's brief; CR-139), rewritten by that persona's runs: the run
 *   (its number, counted across the company's briefs, and its `cor_` id, which is also its Workflow instance; the
 *   brief of the last saved run stays readable while a new one runs),
 *   the persona version it read for, where it stands (`running`,
 *   `waiting` for an agent (CR-185), `completed`, `thin`, `failed`, `stopped`), the brief and the extracted
 *   fields (`ResearchFacts`), the pages it read (each stored in R2 under
 *   `pages/<domain>/<hash>.html`), whether it waits for a person's review
 *   (thin research, AC-F037-4), and who answered and how.
 * - `evidence`: the snippets a run kept (AC-F037-3), best first: the page's
 *   address and title, the exact snippet (it appears in the stored page),
 *   when the page was captured and the SHA-256 of the stored page. Rows of
 *   earlier runs are kept, so a draft's cited evidence stays readable.
 */
import type { NotSavedReason } from "@ce/core/kinds";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

/** One page a run asked for, and what came of it. */
export interface ResearchPage {
  /** The address asked for; the page's key in the R2 cache. */
  address: string;
  /** The address read, after redirects (the one asked, when it was not read). */
  url: string;
  title: string | null;
  /** How it was read: from the R2 cache, with fetch, or through Browser Run; `none` when it was not. */
  via: "cache" | "fetch" | "browser" | "none";
  /** `read`, or why not: robots.txt, the site refused us, or it could not be read. */
  outcome: "read" | "disallowed" | "blocked" | "failed";
  /** SHA-256 (hex) of the stored page, when read. */
  hash: string | null;
  /** When the stored copy was fetched (ms), when read. */
  fetchedAt: number | null;
}

/** The fields research extracts (AC-F037-2), besides the brief itself. */
export interface ResearchFacts {
  whatTheyDo: string | null;
  whoTheyServe: string | null;
  teamSize: string | null;
  locations: string[];
  hiring: string[];
  tools: string[];
  signals: string[];
  /**
   * The persona's rules that rule a company out, each with the words of its
   * pages that show it, or null when they do not (CR-178). Missing before it.
   */
  disqualifiers?: { rule: string; quote: string | null }[];
  /** What a company must have, and what its pages say about it (CR-185): null when they do not. */
  mustHaves?: { rule: string; answer: boolean | null; quote: string | null }[];
  /** The answers to the questions the workspace added to its research task (CR-185). */
  answers?: { name: string; value: string; url: string | null }[];
  /**
   * What the agent collected (CR-189), the most useful topic first. One that
   * was seen names its page and words; `checked` says whether they are on it.
   */
  findings?: ResearchFinding[];
  /** People the agent named who were not saved as contacts (CR-257); missing before it. */
  peopleNotSaved?: PersonNotSaved[];
}

export interface PersonNotSaved {
  name: string;
  title: string | null;
  page: string | null;
  reason: NotSavedReason;
}

/** One fact about a company: seen on a page, or concluded from others. */
export interface ResearchFinding {
  fact: string;
  topic: string;
  seen: boolean;
  /** When it happened: `2026`, `2026-03` or `2026-03-14`; null when not known. */
  date: string | null;
  page: string | null;
  quote: string | null;
  checked: boolean | null;
}

/** What a run keeps while an agent researches the company (CR-185). */
export interface ResearchHandover {
  /** The pages it saved, which the agent reads. */
  pages: ResearchPage[];
  /** The request that started the run: its batch is found by it. */
  correlationId: string;
  /** The version of the ended task the run goes on from; missing while it waits. */
  readonly finish?: number | undefined;
}

export const researchBriefs = sqliteTable(
  "research_briefs",
  {
    ...scopeColumns(),
    /** The `co_` id of the company. One brief per company and persona. */
    companyId: text("company_id").notNull(),
    /** 1 for the company's first run, then 2, 3 and on, across its personas' briefs. */
    run: integer("run").notNull(),
    /** The run's `cor_` id: its Workflow instance. */
    runId: text("run_id").notNull(),
    /** The run whose brief, facts, pages and evidence are stored, or null before any saved one. */
    savedRun: integer("saved_run"),
    personaId: text("persona_id").notNull(),
    personaVersion: integer("persona_version").notNull(),
    status: text("status", {
      enum: ["running", "waiting", "completed", "thin", "failed", "stopped"],
    }).notNull(),
    /** Set once an agent was asked to do the research; the run goes on when its task ends. */
    handedOver: text("handed_over", { mode: "json" }).$type<ResearchHandover>(),
    /** Why the research is thin (a reason of `research.completed`), or null. */
    thinReason: text("thin_reason"),
    /** Why the run failed or stopped (a reason of `research.failed`), or null. */
    failureReason: text("failure_reason"),
    /** Thin research waits for a person's review. */
    needsReview: integer("needs_review", { mode: "boolean" }).notNull(),
    /** The company brief, or null until a run writes one (or when nothing could be read). */
    brief: text("brief"),
    facts: text("facts", { mode: "json" }).$type<ResearchFacts>(),
    pages: text("pages", { mode: "json" }).$type<ResearchPage[]>().notNull(),
    model: text("model"),
    provider: text("provider"),
    promptVersion: text("prompt_version"),
    /** BuildBase user id of who started the run, or null for the system. */
    startedBy: text("started_by"),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at"),
  },
  (table) => [
    uniqueIndex("research_briefs_workspace_company_persona").on(
      table.workspaceId,
      table.companyId,
      table.personaId,
    ),
    index("research_briefs_workspace_status").on(table.workspaceId, table.status),
  ],
);

export const evidence = sqliteTable(
  "evidence",
  {
    ...scopeColumns(),
    companyId: text("company_id").notNull(),
    /** The run that kept it (`research_briefs.run`). */
    run: integer("run").notNull(),
    /** 1 for the best snippet of the run, then 2, 3 and on. */
    rank: integer("rank").notNull(),
    sourceUrl: text("source_url").notNull(),
    pageTitle: text("page_title"),
    /** Exactly as it appears in the stored page's text. */
    snippet: text("snippet").notNull(),
    /** Which extracted field it backs (`hiring`, `signals`, ...). */
    supports: text("supports").notNull(),
    /** What the words show, in one sentence, and when it happened (CR-189); null for a plain quote. */
    fact: text("fact"),
    happenedOn: text("happened_on"),
    /** When the page was captured (ms). */
    capturedAt: integer("captured_at").notNull(),
    /** SHA-256 (hex) of the stored page. */
    pageHash: text("page_hash").notNull(),
  },
  (table) => [
    uniqueIndex("evidence_workspace_company_run_rank").on(
      table.workspaceId,
      table.companyId,
      table.run,
      table.rank,
    ),
  ],
);
