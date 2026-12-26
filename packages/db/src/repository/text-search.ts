/**
 * Companies and people whose text contains what someone typed, anywhere in
 * it and in any case (CR-230). The FTS5 indexes `companies_search` and
 * `contacts_search` (migration 0082, kept by triggers) hold which rows have
 * which three letters, so for most texts only the few rows that may match are
 * read. A text many rows have, or one shorter than three letters, is compared
 * row by row in the order of the list instead: its first page is soon full.
 */
import { SEARCH_INDEX_MATCHES_MAX } from "@ce/core/constants";
import { sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { companies, contacts } from "../schema/companies.ts";
import { trigramQuery } from "./expressions.ts";
import type { ScopedRepository } from "./scoped-repository.ts";

const eitherContains = (one: SQLiteColumn, other: SQLiteColumn, text: string) =>
  sql`(instr(lower(${one}), lower(${text})) > 0 or instr(lower(${other}), lower(${text})) > 0)`;

const companyHas = (text: string) => eitherContains(companies.name, companies.domain, text);
const contactHas = (text: string) => eitherContains(contacts.name, contacts.email, text);

type SearchIndex = "companies_search" | "contacts_search";

const found = (index: SearchIndex, query: string) =>
  sql`select rowid from ${sql.identifier(index)} where ${sql.identifier(index)} match ${query}`;

/** Which of the indexes answer the query with few enough rows to read them all. */
async function narrowing<Index extends SearchIndex>(
  workspace: ScopedRepository,
  query: string,
  indexes: readonly Index[],
): Promise<Record<Index, boolean>> {
  const fields = Object.fromEntries(
    indexes.map((index) => [
      index,
      sql<number>`(select count(*) from (${found(index, query)} limit ${SEARCH_INDEX_MATCHES_MAX + 1}))`,
    ]),
  ) as Record<Index, SQL<number>>;
  // One row of the workspace carries the answer; without a company there is nothing to find.
  const [counts] = await workspace.aggregate(companies, fields, { groupBy: [], limit: 1 });
  const few = (index: Index) => (counts?.[index] ?? 0) <= SEARCH_INDEX_MATCHES_MAX;
  return Object.fromEntries(indexes.map((index) => [index, few(index)])) as Record<Index, boolean>;
}

const companyFound = (query: string, text: string) =>
  sql`(companies.rowid in (${found("companies_search", query)}) and ${companyHas(text)})`;

/** The rows of `companies` with the text in their name or domain. */
export async function companySearch(workspace: ScopedRepository, text: string): Promise<SQL> {
  const query = trigramQuery(text);
  if (query === null) return companyHas(text);
  const { companies_search: few } = await narrowing(workspace, query, ["companies_search"]);
  return few ? companyFound(query, text) : companyHas(text);
}

/** The rows of `contacts` with the text in their name or address, or at a company that has it. */
export async function personSearch(workspace: ScopedRepository, text: string): Promise<SQL> {
  const query = trigramQuery(text);
  const few =
    query === null
      ? null
      : await narrowing(workspace, query, ["companies_search", "contacts_search"]);
  const atCompany =
    query !== null && few?.companies_search === true
      ? sql`contacts.company_id in ${workspace.values(companies, companies.id, companyFound(query, text))}`
      : sql`exists (select 1 from companies where companies.id = contacts.company_id and companies.workspace_id = contacts.workspace_id and ${companyHas(text)})`;
  if (query === null || few?.companies_search !== true || !few.contacts_search)
    return sql`(${contactHas(text)} or ${atCompany})`;
  return sql`contacts.rowid in (
    select contacts.rowid from contacts where contacts.rowid in (${found("contacts_search", query)}) and ${contactHas(text)}
    union select contacts.rowid from contacts where ${workspace.scopeFilter(contacts)} and ${atCompany})`;
}
