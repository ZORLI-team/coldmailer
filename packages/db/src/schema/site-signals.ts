/**
 * Site signals (CR-141): what each research run saw on a company's stored
 * pages, one row per run and catalog signal (`@ce/core/site-signals`),
 * present or absent. Rows are observations and are never rewritten: a
 * company's current value of a signal is its row of the latest run that
 * observed it, and earlier rows stay as its history.
 *
 * A present signal carries where it was seen: the page's address and
 * title, the matched HTML (word for word from the stored page, whitespace
 * folded), when the page was captured and the SHA-256 of the stored page.
 * An absent one carries none, only how many pages were checked and
 * whether any was read through a real browser: an absence may target a
 * company, never be claimed in an email.
 *
 * `own_site_signals` are the signals a workspace defines for its own product
 * (CR-180): a name and the words or domains to look for. Their observations
 * are rows of `site_signals` under the signal's id, with the version of what
 * it looked for then; a company with none for the current version is not
 * checked for it yet.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const siteSignals = sqliteTable(
  "site_signals",
  {
    ...scopeColumns(),
    /** The `co_` id of the company. */
    companyId: text("company_id").notNull(),
    /** The research run that saw it (`research_briefs.run`). */
    run: integer("run").notNull(),
    /** The run's `cor_` id. */
    runId: text("run_id").notNull(),
    /** The catalog code (`google_ads`, `online_booking`, ...), or an own signal's `sgn_` id. */
    code: text("code").notNull(),
    /** The own signal's version it was looked for with (CR-180); 0 for the catalog's. */
    version: integer("version").notNull().default(0),
    present: integer("present", { mode: "boolean" }).notNull(),
    /** Where a present signal was seen; null when absent. */
    sourceUrl: text("source_url"),
    pageTitle: text("page_title"),
    snippet: text("snippet"),
    capturedAt: integer("captured_at"),
    pageHash: text("page_hash"),
    /** How many stored pages the run checked. */
    pagesChecked: integer("pages_checked").notNull(),
    /** Whether any page checked was read through a real browser. */
    rendered: integer("rendered", { mode: "boolean" }).notNull(),
    /** When the run observed it (ms). */
    observedAt: integer("observed_at").notNull(),
  },
  (table) => [
    uniqueIndex("site_signals_workspace_company_run_code_version").on(
      table.workspaceId,
      table.companyId,
      table.run,
      table.code,
      table.version,
    ),
    index("site_signals_workspace_code_present").on(table.workspaceId, table.code, table.present),
  ],
);

export const ownSiteSignals = sqliteTable(
  "own_site_signals",
  {
    ...scopeColumns(),
    /** An `sgn_` id. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** Whole words or phrases of a page's visible text; any one is a hit. */
    words: text("words", { mode: "json" }).$type<string[]>().notNull(),
    /** Domains a page links to or loads from; any one is a hit. */
    addresses: text("addresses", { mode: "json" }).$type<string[]>().notNull(),
    /** Whether a first email may cite it; off until a person turns it on. */
    inFirstEmails: integer("in_first_emails", { mode: "boolean" }).notNull(),
    /** 1, then one more for each change to its words or addresses. */
    version: integer("version").notNull(),
    /** When it was archived; null while in use. */
    archivedAt: integer("archived_at"),
    /** Who defined or last changed it: a user id. */
    changedBy: text("changed_by").notNull(),
  },
  (table) => [index("own_site_signals_workspace").on(table.workspaceId, table.archivedAt)],
);
