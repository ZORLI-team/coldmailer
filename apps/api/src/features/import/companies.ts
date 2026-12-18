/**
 * Reading the workspace's companies and the people at them (F-036 screens:
 * Companies), newest first, a page at a time by id (ids sort by time), and
 * finding a person by address for the outreach filter, reply drafts and
 * enrolments.
 */
import { COMPANIES_PAGE_SIZE } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  asc,
  companies,
  contacts,
  desc,
  eq,
  isNotNull,
  isNull,
  lt,
  type Row,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";
import { slices } from "./chunks.ts";
import { IMPORT_ERRORS } from "./errors.ts";

export type CompanyRow = Row<typeof companies>;
export type ContactRow = Row<typeof contacts>;

export interface CompanyPage {
  readonly items: readonly (CompanyRow & { readonly people: number })[];
  /** The `before` of the next page, or null on the last. */
  readonly next: string | null;
}

async function peopleCounts(workspace: ScopedRepository, ids: readonly string[]) {
  const counts = new Map<string, number>();
  for (const slice of slices(ids)) {
    const rows = await workspace.select(contacts, { where: inJsonList(contacts.companyId, slice) });
    for (const row of rows) counts.set(row.companyId, (counts.get(row.companyId) ?? 0) + 1);
  }
  return counts;
}

export async function companyPage(
  workspace: ScopedRepository,
  before: string | null,
  archived = false,
): Promise<CompanyPage> {
  const rows = await workspace.select(companies, {
    where: and(
      before === null ? undefined : lt(companies.id, before),
      archived ? isNotNull(companies.archivedAt) : isNull(companies.archivedAt),
    ),
    orderBy: [desc(companies.id)],
    limit: COMPANIES_PAGE_SIZE + 1,
  });
  const page = rows.slice(0, COMPANIES_PAGE_SIZE);
  const counts = await peopleCounts(
    workspace,
    page.map((row) => row.id),
  );
  return {
    items: page.map((row) => ({ ...row, people: counts.get(row.id) ?? 0 })),
    next: rows.length > COMPANIES_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
  };
}

/** One company and its people (the first COMPANIES_PAGE_SIZE, oldest first). */
export async function companyWithPeople(
  workspace: ScopedRepository,
  id: string,
): Promise<{ company: CompanyRow; people: ContactRow[] }> {
  const [company] = await workspace.select(companies, { where: eq(companies.id, id), limit: 1 });
  if (company === undefined) throw new AppError(IMPORT_ERRORS.companyNotFound);
  const people = await workspace.select(contacts, {
    where: eq(contacts.companyId, id),
    orderBy: [asc(contacts.id)],
    limit: COMPANIES_PAGE_SIZE,
  });
  return { company, people };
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
