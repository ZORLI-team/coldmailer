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
    /** The catalog code (`google_ads`, `online_booking`, ...). */
    code: text("code").notNull(),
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
    uniqueIndex("site_signals_workspace_company_run_code").on(
      table.workspaceId,
      table.companyId,
      table.run,
      table.code,
    ),
    index("site_signals_workspace_code_present").on(table.workspaceId, table.code, table.present),
  ],
);
