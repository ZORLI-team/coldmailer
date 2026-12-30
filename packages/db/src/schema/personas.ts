/**
 * Personas (F-034, built by T-044): who the workspace writes to, and why.
 *
 * - `personas`: one persona, personal or shared (its ownership row in
 *   `resource_scopes` says which; AC-F034-4). `version` is its current
 *   version; saving an edit writes the next `persona_versions` row and moves
 *   it, so a saved version never changes (AC-F034-2).
 * - `persona_versions`: the content of one version: its name, the offer it
 *   sells, and each part (titles, seniority, company filters, signals,
 *   keywords, negative keywords, pains, disqualifiers and research settings),
 *   each with the why note that explains it (AC-F034-1), and its site
 *   signal rules (CR-141) and what a company must have (CR-185).
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

/** A list of values with the reason for them. */
export interface PersonaListPart {
  values: string[];
  why: string | null;
}

/** Which companies fit: industries, a staff range and where they are. */
export interface PersonaCompanyPart {
  industries: string[];
  employeesMin: number | null;
  employeesMax: number | null;
  locations: string[];
  why: string | null;
}

/** How research reads a company: the pages to look for, its page budget and the fit threshold. */
export interface PersonaResearchPart {
  pages: string[];
  maxPages: number;
  fitThreshold: number;
  why: string | null;
}

/**
 * How the persona uses site signals (CR-141), by catalog code or an own
 * signal's id (CR-180): a company whose pages lacked a required one, or
 * showed an excluded one, is turned away by it; each boosted one
 * its pages show adds to the score.
 */
export interface PersonaSiteSignalPart {
  required: string[];
  excluded: string[];
  boosted: string[];
  why: string | null;
}

export const personas = sqliteTable(
  "personas",
  {
    ...scopeColumns(),
    /** A `prs_` id. */
    id: text("id").primaryKey(),
    /** The current version's name, for lists. */
    name: text("name").notNull(),
    /** The current version. */
    version: integer("version").notNull(),
    /** The current version's offer (an `ofr_` id), or null, for lists. */
    offerId: text("offer_id"),
    /** BuildBase user ids of who created it and who saved the current version. */
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    /** When a person archived it (CR-123, FLOW-9): hidden from lists; null while in use. */
    archivedAt: integer("archived_at"),
  },
  (table) => [index("personas_workspace_id").on(table.workspaceId, table.id)],
);

export const personaVersions = sqliteTable(
  "persona_versions",
  {
    ...scopeColumns(),
    personaId: text("persona_id").notNull(),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    /** The `ofr_` id of the offer this persona is for, or null. */
    offerId: text("offer_id"),
    titles: text("titles", { mode: "json" }).$type<PersonaListPart>().notNull(),
    /** Seniority levels, from the persona feature's list. */
    seniority: text("seniority", { mode: "json" }).$type<PersonaListPart>().notNull(),
    companies: text("companies", { mode: "json" }).$type<PersonaCompanyPart>().notNull(),
    signals: text("signals", { mode: "json" }).$type<PersonaListPart>().notNull(),
    keywords: text("keywords", { mode: "json" }).$type<PersonaListPart>().notNull(),
    negatives: text("negatives", { mode: "json" }).$type<PersonaListPart>().notNull(),
    pains: text("pains", { mode: "json" }).$type<PersonaListPart>().notNull(),
    disqualifiers: text("disqualifiers", { mode: "json" }).$type<PersonaListPart>().notNull(),
    research: text("research", { mode: "json" }).$type<PersonaResearchPart>().notNull(),
    /** What a company must have (CR-185); null for versions saved before it, read as none. */
    mustHaves: text("must_haves", { mode: "json" }).$type<PersonaListPart>(),
    /** Its site signal rules (CR-141); null for versions saved before them, read as none. */
    siteSignals: text("site_signals", { mode: "json" }).$type<PersonaSiteSignalPart>(),
    /** Whether people whose job title nobody knows fit too, such as an author (CR-255); null is no. */
    untitled: integer("untitled", { mode: "boolean" }),
    /** BuildBase user id of who saved this version. */
    savedBy: text("saved_by").notNull(),
  },
  (table) => [
    uniqueIndex("persona_versions_workspace_persona_version").on(
      table.workspaceId,
      table.personaId,
      table.version,
    ),
  ],
);
