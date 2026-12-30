/**
 * Reading the workspace's companies and the people at them (F-036 screens:
 * Companies), newest first, a page at a time by id (ids sort by time), and
 * finding a person by address for the outreach filter, reply drafts and
 * enrolments.
 */
import { COMPANIES_PAGE_SIZE, IMPORT_FIELD_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { COMPANY_STAGES } from "@ce/core/places";
import {
  and,
  asc,
  companies,
  companyByName,
  companySearch,
  contacts,
  countAll,
  desc,
  eq,
  type PersonNotSaved,
  type Row,
  type ScopedRepository,
  inJsonList,
  researchBriefs,
} from "@ce/db";
import {
  currentSignals,
  NO_SIGNAL_FILTER,
  signalFilterOf,
  type SignalFilter,
  type SiteSignalRow,
} from "../site-signals/index.ts";
import { placesOfCompanies } from "../places/counts.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import {
  afterValue,
  anyOf,
  byCreation,
  defineList,
  readPage,
  searchText,
  since,
  until,
  type ListRead,
  type Page,
} from "../../http/lists/index.ts";
import { archivedFilter } from "../archiving/query.ts";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

export type CompanyRow = Row<typeof companies>;
export type ContactRow = Row<typeof contacts>;

/** The workspace's companies, newest first. */
export const COMPANIES = defineList({
  sorts: {
    ...byCreation(companies.id),
    name: [
      { field: "name", elseField: "domain", column: companyByName },
      { field: "id", column: companies.id },
    ],
  },
  defaultSort: "-createdAt",
  filters: {
    archived: archivedFilter(companies.archivedAt),
    // `companyPage` finds them: it asks the search index first (CR-230).
    q: searchText("Only companies whose name or domain contains this, in any case."),
    stage: anyOf(companies.stage, z.enum(COMPANY_STAGES), "Only companies at this stage."),
    industry: anyOf(
      companies.industry,
      z.string().trim().min(1).max(IMPORT_FIELD_MAX_CHARACTERS),
      "Only companies of this industry, written as the company has it.",
    ),
    source: anyOf(
      companies.source,
      z.enum(companies.source.enumValues),
      "Only companies that came in this way.",
    ),
    importId: anyOf(
      companies.importId,
      z.string().regex(idPattern("cor")),
      "Only companies this import added.",
    ),
    addedSince: since(companies.createdAt, "Added at this time (ms since the epoch) or later."),
    addedUntil: until(companies.createdAt, "Added before this time (ms since the epoch)."),
  },
  countable: true,
  pageSize: COMPANIES_PAGE_SIZE,
  legacy: afterValue("before", z.string().regex(idPattern("co"))),
});

export type ListedCompany = CompanyRow & {
  readonly people: number;
  /** Where it stands (CR-204), as `<stage>:<reason>`. */
  readonly place: string;
  /** Its current site signals (CR-141), present and absent. */
  readonly signals: readonly SiteSignalRow[];
};

async function peopleCounts(workspace: ScopedRepository, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await workspace.aggregate(
    contacts,
    { companyId: contacts.companyId, people: countAll },
    { where: inJsonList(contacts.companyId, ids), groupBy: [contacts.companyId] },
  );
  return new Map(rows.map(({ companyId, people }) => [companyId, people]));
}

export async function companyPage(
  workspace: ScopedRepository,
  read: ListRead<string>,
  signals: SignalFilter = NO_SIGNAL_FILTER,
  search?: string,
  /** The condition of a saved detail (CR-261). */
  saved?: ReturnType<typeof and>,
): Promise<Page<ListedCompany, string>> {
  const wanted = and(
    signalFilterOf(signals),
    saved,
    search === undefined ? undefined : await companySearch(workspace, search),
  );
  const { rows, ...next } = await readPage(workspace, companies, read, wanted);
  const ids = rows.map((row) => row.id);
  const [counts, seen, places] = await Promise.all([
    peopleCounts(workspace, read.wants("people") ? ids : []),
    currentSignals(workspace, read.wants("signals", "ownSignals") ? ids : []),
    placesOfCompanies(workspace, read.wants("place") ? ids : []),
  ]);
  return {
    rows: rows.map((row) => ({
      ...row,
      people: counts.get(row.id) ?? 0,
      place: places.get(row.id) ?? "",
      signals: seen.get(row.id) ?? [],
    })),
    ...next,
  };
}

/** One company and its people (the first COMPANIES_PAGE_SIZE, oldest first). */
/** People research named there and did not save (CR-257), each once, leaving out who is there by now. */
async function notSavedAt(
  workspace: ScopedRepository,
  companyId: string,
  people: readonly ContactRow[],
): Promise<PersonNotSaved[]> {
  const briefs = await workspace.select(researchBriefs, {
    where: eq(researchBriefs.companyId, companyId),
    orderBy: [desc(researchBriefs.startedAt)],
  });
  const seen = new Set(people.map(({ name }) => name?.toLowerCase()));
  return briefs
    .flatMap(({ facts }) => facts?.peopleNotSaved ?? [])
    .filter(({ name }) => {
      const key = name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export async function companyWithPeople(
  workspace: ScopedRepository,
  id: string,
): Promise<{
  company: CompanyRow & { readonly place: string };
  people: ContactRow[];
  signals: SiteSignalRow[];
  notSaved: PersonNotSaved[];
}> {
  const [company] = await workspace.select(companies, { where: eq(companies.id, id), limit: 1 });
  if (company === undefined) throw new AppError(IMPORT_ERRORS.companyNotFound);
  const signals = (await currentSignals(workspace, [id])).get(id) ?? [];
  const people = await workspace.select(contacts, {
    where: eq(contacts.companyId, id),
    orderBy: [asc(contacts.id)],
    limit: COMPANIES_PAGE_SIZE,
  });
  const place = (await placesOfCompanies(workspace, [id])).get(id) ?? "";
  return {
    company: { ...company, place },
    people,
    signals,
    notSaved: await notSavedAt(workspace, id, people),
  };
}

/** The person with this id, else with this address (any case), in the workspace; null when none. */
export async function findContact(
  workspace: ScopedRepository,
  by: { readonly id?: Id<"ct"> | null; readonly email?: string | null },
): Promise<ContactRow | null> {
  const where =
    by.id !== undefined && by.id !== null
      ? eq(contacts.id, by.id)
      : by.email !== undefined && by.email !== null
        ? eq(contacts.email, by.email.trim().toLowerCase())
        : null;
  if (where === null) return null;
  const [row] = await workspace.select(contacts, { where, limit: 1 });
  return row ?? null;
}
