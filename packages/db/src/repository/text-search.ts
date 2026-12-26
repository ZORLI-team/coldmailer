/**
 * Companies and people whose text contains what someone typed, anywhere in
 * it and in any case (CR-230). The FTS5 indexes `companies_search` and
 * `contacts_search` (migration 0082, kept by triggers) hold which rows have
 * which three letters, so for most texts only the few rows that may match are
 * read. Two letters are looked up as the start of such three (CR-235). A text
 * many rows have, or a single letter, is compared row by row in the order of
 * the list instead: its first page is soon full.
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

/** The rowids an index holds for the text, to compare; null when that is too many, or it cannot say. */
type Found<Index extends SearchIndex> = Record<Index, SQL | null>;

/** One row of the workspace carries the answers; without a company there is nothing to find. */
async function answers<Index extends SearchIndex, Answer>(
  workspace: ScopedRepository,
  indexes: readonly Index[],
  answer: (index: Index) => SQL<Answer>,
): Promise<Partial<Record<Index, Answer>>> {
  const fields = Object.fromEntries(indexes.map((index) => [index, answer(index)])) as Record<
    Index,
    SQL<Answer>
  >;
  const [row] = await workspace.aggregate(companies, fields, { groupBy: [], limit: 1 });
  return row ?? {};
}

/** What the indexes hold for a text of three letters or more. */
async function foundLong<Index extends SearchIndex>(
  workspace: ScopedRepository,
  query: string,
  indexes: readonly Index[],
): Promise<Found<Index>> {
  const counts = await answers(
    workspace,
    indexes,
    (index) =>
      sql<number>`(select count(*) from (${found(index, query)} limit ${SEARCH_INDEX_MATCHES_MAX + 1}))`,
  );
  const rowsOf = (index: Index) =>
    (counts[index] ?? 0) <= SEARCH_INDEX_MATCHES_MAX ? found(index, query) : null;
  return Object.fromEntries(indexes.map((index) => [index, rowsOf(index)])) as Found<Index>;
}

/** Two letters, digits or signs whose case SQLite and the index fold alike. */
const PAIR = /^[!-~]{2}$/;
/** After every character that may follow the pair. */
const LAST_CHARACTER = "\u{10ffff}";

/** The words of each index (migration 0087), and what its texts end with. */
const PAIRS = {
  companies_search: { terms: "companies_terms", table: companies, end: companies.domain },
  contacts_search: { terms: "contacts_terms", table: contacts, end: contacts.email },
} as const;

/**
 * What the indexes hold for a text of two letters (CR-235): those that start
 * one of the three-letter parts they know, and the texts that end with it,
 * which start none.
 */
async function foundPair<Index extends SearchIndex>(
  workspace: ScopedRepository,
  text: string,
  indexes: readonly Index[],
): Promise<Found<Index>> {
  const pair = text.toLowerCase();
  const known = await answers(
    workspace,
    indexes,
    (index) =>
      sql<string>`(select json_object('rows', coalesce(sum(doc), 0), 'parts', json_group_array(term)) from ${sql.identifier(PAIRS[index].terms)} where term >= ${pair} and term < ${pair + LAST_CHARACTER})`,
  );
  const rowsOf = (index: Index) => {
    const { rows, parts } = JSON.parse(known[index] ?? '{"rows":0,"parts":[]}') as {
      rows: number;
      parts: string[];
    };
    if (rows > SEARCH_INDEX_MATCHES_MAX) return null;
    const { table, end } = PAIRS[index];
    const ending = sql`select ${table}.rowid from ${table} where ${workspace.scopeFilter(table)} and lower(substr(${end}, -2)) = ${pair}`;
    if (parts.length === 0) return ending;
    const query = parts.map((part) => `"${part.replaceAll('"', '""')}"`).join(" OR ");
    return sql`${found(index, query)} union ${ending}`;
  };
  return Object.fromEntries(indexes.map((index) => [index, rowsOf(index)])) as Found<Index>;
}

/** What the indexes hold for the text; nothing they can answer for a single letter, or two of another script. */
async function foundIn<Index extends SearchIndex>(
  workspace: ScopedRepository,
  text: string,
  indexes: readonly Index[],
): Promise<Partial<Found<Index>>> {
  const query = trigramQuery(text);
  if (query !== null) return await foundLong(workspace, query, indexes);
  return PAIR.test(text) ? await foundPair(workspace, text, indexes) : {};
}

const companyFound = (rows: SQL, text: string) =>
  sql`(companies.rowid in (${rows}) and ${companyHas(text)})`;

/** The rows of `companies` with the text in their name or domain. */
export async function companySearch(workspace: ScopedRepository, text: string): Promise<SQL> {
  const { companies_search: rows } = await foundIn(workspace, text, ["companies_search"]);
  return rows ? companyFound(rows, text) : companyHas(text);
}

/** The rows of `contacts` with the text in their name or address, or at a company that has it. */
export async function personSearch(workspace: ScopedRepository, text: string): Promise<SQL> {
  const { companies_search: ofCompanies, contacts_search: ofPeople } = await foundIn(
    workspace,
    text,
    ["companies_search", "contacts_search"],
  );
  const atCompany = ofCompanies
    ? sql`contacts.company_id in ${workspace.values(companies, companies.id, companyFound(ofCompanies, text))}`
    : sql`exists (select 1 from companies where companies.id = contacts.company_id and companies.workspace_id = contacts.workspace_id and ${companyHas(text)})`;
  if (!ofCompanies || !ofPeople) return sql`(${contactHas(text)} or ${atCompany})`;
  return sql`contacts.rowid in (
    select contacts.rowid from contacts where contacts.rowid in (${ofPeople}) and ${contactHas(text)}
    union select contacts.rowid from contacts where ${workspace.scopeFilter(contacts)} and ${atCompany})`;
}
