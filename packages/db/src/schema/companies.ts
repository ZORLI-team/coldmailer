/**
 * Prospects (F-036, built by T-047): the companies a workspace may research
 * and write to, the people at them, and the imports that brought them in.
 *
 * - `companies`: one company per domain in a workspace (lower case, without
 *   `www.`), with what an import named about it. `status` is where it stands
 *   (`new` until research picks it up; research, fit scoring and campaigns
 *   add their own states).
 * - `contacts`: one person at a company, by address (lower case) when one is
 *   known, with their IANA time zone for the send window (CR-059).
 * - `imports`: one CSV, domain list or discovery import: who ran it, how many
 *   rows it read, what it added, and every row it skipped with the reason.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { stageColumn, scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const IMPORT_SOURCES = ["csv", "domains", "discovery"] as const;
// `mail`: made from an address's domain when the first thread with it opened (CR-124).
const COMPANY_SOURCES = [...IMPORT_SOURCES, "mail"] as const;
const IMPORT_STATUSES = ["running", "done", "failed"] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];
export type CompanySource = (typeof COMPANY_SOURCES)[number];

/** A row an import left out: its number in the file (1 is the first data row) and why. */
export interface ImportSkip {
  row: number;
  /** `company` when the whole row was left out, `contact` when only its person was, `attribute` when one value was (CR-261). */
  part: "company" | "contact" | "attribute";
  reason: string;
  /** The title of the attribute whose value was left out. */
  attribute?: string;
}

export const companies = sqliteTable(
  "companies",
  {
    ...scopeColumns(),
    /** A `co_` id. */
    id: text("id").primaryKey(),
    /** The company's name as imported, or null when only its domain is known. */
    name: text("name"),
    /** Lower case, without scheme, `www.`, port or path. One company per domain. */
    domain: text("domain").notNull(),
    employees: integer("employees"),
    industry: text("industry"),
    location: text("location"),
    status: text("status").notNull(),
    source: text("source", { enum: COMPANY_SOURCES }).notNull(),
    /** The import that added it, or null when it was added another way. */
    importId: text("import_id"),
    /** BuildBase user id of who added it. */
    addedBy: text("added_by").notNull(),
    /** When a person archived it (CR-123, FLOW-9): hidden from lists; null while in use. */
    archivedAt: integer("archived_at"),
    ...stageColumn(),
  },
  (table) => [
    uniqueIndex("companies_workspace_domain").on(table.workspaceId, table.domain),
    index("companies_workspace_id").on(table.workspaceId, table.id),
    // What one import added (CR-247).
    index("companies_workspace_import").on(table.workspaceId, table.importId, table.id),
    // The list by name (CR-210); `companyByName` is the same expression.
    index("companies_workspace_name").on(
      table.workspaceId,
      sql`coalesce(${table.name}, ${table.domain}) collate nocase`,
      table.id,
    ),
    // Companies at a stage, and how many of them are in use (CR-230).
    index("companies_workspace_stage").on(
      table.workspaceId,
      table.stage,
      table.id,
      table.archivedAt,
    ),
    // Companies of an industry, also one that few or none have (CR-230).
    index("companies_workspace_industry").on(table.workspaceId, table.industry, table.id),
  ],
);

export const contacts = sqliteTable(
  "contacts",
  {
    ...scopeColumns(),
    /** A `ct_` id. */
    id: text("id").primaryKey(),
    /** The `co_` id of their company. */
    companyId: text("company_id").notNull(),
    /** Lower case; null until an address is found (contact finding, T-050). */
    email: text("email"),
    name: text("name"),
    firstName: text("first_name"),
    title: text("title"),
    /** IANA time zone, such as `Europe/Berlin`; null when not known. */
    timeZone: text("time_zone"),
    status: text("status").notNull(),
    importId: text("import_id"),
    addedBy: text("added_by").notNull(),
    /** The company's page research found them on; null when someone else added them (CR-172). */
    foundOn: text("found_on"),
    /** A shared inbox its pages show (`info@`), offered while they have no address (CR-172). */
    sharedAddress: text("shared_address"),
    ...stageColumn(),
  },
  (table) => [
    uniqueIndex("contacts_workspace_email").on(table.workspaceId, table.email),
    index("contacts_workspace_company").on(table.workspaceId, table.companyId),
    index("contacts_workspace_id").on(table.workspaceId, table.id),
    // People at a stage, and how many (CR-230).
    index("contacts_workspace_stage").on(table.workspaceId, table.stage, table.id),
  ],
);

export const imports = sqliteTable(
  "imports",
  {
    ...scopeColumns(),
    /** A `cor_` id: the correlation id its rows, events and logs carry. */
    id: text("id").primaryKey(),
    source: text("source", { enum: IMPORT_SOURCES }).notNull(),
    /** The file's name, for CSV imports. */
    fileName: text("file_name"),
    /** Which column fed which field, for CSV imports. */
    mapping: text("mapping", { mode: "json" }).$type<Record<string, string>>(),
    rows: integer("rows").notNull(),
    companiesAdded: integer("companies_added").notNull(),
    contactsAdded: integer("contacts_added").notNull(),
    skipped: text("skipped", { mode: "json" }).$type<ImportSkip[]>().notNull(),
    importedBy: text("imported_by").notNull(),
    /** Every skipped row; `skipped` lists the first IMPORT_SKIPS_KEPT. Null before CR-232: all are listed. */
    skippedCount: integer("skipped_count"),
    /** A large file is imported in parts by the queue (CR-232): `running` until the last is done. */
    status: text("status", { enum: IMPORT_STATUSES }).notNull().default("done"),
    /** Its rows, IMPORT_ROWS_MAX at a time, and how many of those parts are in. */
    parts: integer("parts").notNull().default(1),
    partsDone: integer("parts_done").notNull().default(1),
    /** The error code when it stopped part way; what was added stays. */
    failureCode: text("failure_code"),
    /** A member's agent gave the rows, not the member (CR-243). */
    byAgent: integer("by_agent", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [index("imports_workspace_created").on(table.workspaceId, table.createdAt)],
);
