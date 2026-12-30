/**
 * SQL expressions features use in the filters and changes of scoped queries,
 * so no feature writes SQL of its own (AC-F004-2). Each one is worked out by
 * D1 inside the statement it is part of.
 */
import { sql, SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { MS_PER_DAY } from "@ce/core/time";
import { companies } from "../schema/companies.ts";

/** `column + delta`, for counters changed inside a batch's transaction. */
export function increment(column: SQLiteColumn, delta: number): SQL<number> {
  return sql<number>`${column} + ${delta}`;
}

/** `column + days`, in milliseconds, for a time some days after another. */
export function daysAfter(column: SQLiteColumn, days: SQLiteColumn): SQL<number> {
  return sql<number>`${column} + ${days} * ${MS_PER_DAY}`;
}

/**
 * `column in (the values)`, with the values bound as one JSON parameter, so
 * a list of any length stays within D1's limit of bound parameters.
 */
export function inJsonList(column: SQLiteColumn, values: readonly string[]): SQL {
  return sql`${column} in (select value from json_each(${JSON.stringify(values)}))`;
}

/**
 * `column`, kept from choosing the index: SQLite then looks the rows up by the
 * other conditions. For a column with few values, such as a status, beside an
 * id: without table statistics SQLite may otherwise read every row of that
 * status (CR-229).
 */
export function notIndexed(column: SQLiteColumn): SQL {
  return sql`+${column}`;
}

/**
 * `column in (the rowids an FTS5 table matches)`: `column` holds the rowid
 * of each row's entry in the full-text index `ftsTable`; `query` is an FTS5
 * query, bound as a parameter.
 */
export function matchesFullText(column: SQLiteColumn, ftsTable: string, query: string): SQL {
  const fts = sql.identifier(ftsTable);
  return sql`${column} in (select rowid from ${fts} where ${fts} match ${query})`;
}

type Columns = SQLiteColumn | readonly SQLiteColumn[];

/** The text of the columns, a line each. */
function textOf(columns: Columns): SQL {
  if (!Array.isArray(columns)) return sql`${columns}`;
  const texts = (columns as readonly SQLiteColumn[]).map((column) => sql`coalesce(${column}, '')`);
  return sql.join(texts, sql` || char(10) || `);
}

/**
 * Whether the text of one of `columns` contains any of `values`, ignoring
 * case, with the values bound as one JSON parameter: `exists (select 1 from
 * json_each(?) where instr(lower(column), lower(value)) > 0)`. Several
 * columns are compared as one text, so a row is looked at once for each value
 * however many there are (CR-235); a value has no line break. For finding
 * rows that mention a person (data rights, T-065); never for hot paths.
 */
export function containsAny(columns: Columns, values: readonly string[]): SQL {
  return sql`exists (select 1 from json_each(${JSON.stringify(values)}) where instr(lower(${textOf(columns)}), lower(value)) > 0)`;
}

/** `containsAny` for email addresses: a text without an @ is passed over at once (CR-235). */
export function containsAddress(columns: Columns, addresses: readonly string[]): SQL {
  return sql`(instr(${textOf(columns)}, '@') > 0 and ${containsAny(columns, addresses)})`;
}

const TRIGRAM = 3;
/** Parts of a word looked up in the index; more would cost more reads than they rule out. */
const TRIGRAMS_ASKED = 6;

/**
 * An FTS5 query for the entries of a trigram index that may contain `text`:
 * some of its three-letter parts, spread over it. Null for a shorter text,
 * which such an index cannot find. The caller compares the text itself too.
 */
export function trigramQuery(text: string): string | null {
  const letters = Array.from(text);
  const last = letters.length - TRIGRAM;
  if (last < 0) return null;
  const count = Math.min(TRIGRAMS_ASKED, Math.ceil(letters.length / TRIGRAM));
  const starts = Array.from({ length: count }, (_, at) =>
    count === 1 ? 0 : Math.round((at * last) / (count - 1)),
  );
  const parts = starts.map((start) => letters.slice(start, start + TRIGRAM).join(""));
  return [...new Set(parts)].map((part) => `"${part.replaceAll('"', '""')}"`).join(" AND ");
}

/** The order rows were written in (SQLite's rowid), for paging through a whole table. */
export const rowOrder: SQL<number> = sql<number>`rowid`;

/** The rows written after the one at `row` in that order. */
export function writtenAfter(row: number): SQL {
  return sql`rowid > ${row}`;
}

/** The rows at these places in that order. */
export function writtenAt(rows: readonly number[]): SQL {
  return sql`rowid in (select value from json_each(${JSON.stringify(rows)}))`;
}

/** The sum of a numeric column over a group, 0 for no rows: for `ScopedRepository.aggregate`. */
export function sumOf(column: SQLiteColumn): SQL<number> {
  return sql<number>`coalesce(sum(${column}), 0)`;
}

/** The smallest value of a column over a group (nulls left out), or null: for `aggregate`. */
export function minOf(column: SQLiteColumn): SQL<string | null> {
  return sql<string | null>`min(${column})`;
}

/** The largest value of a column over a group (nulls left out), or null: for `aggregate`. */
export function maxOf(column: SQLiteColumn): SQL<number | null> {
  return sql<number | null>`max(${column})`;
}

/** How many rows a group holds: for `aggregate`. */
export const countAll: SQL<number> = sql<number>`count(*)`;

/** `coalesce(first, second)`: a time that falls back to another column, to sort or page on. */
export function coalesceOf(first: SQLiteColumn, second: SQLiteColumn): SQL<number> {
  return sql<number>`coalesce(${first}, ${second})`;
}

/**
 * Keyset paging newest first on (`time`, `prefix` + `id`): the rows after the
 * cursor's entry, whose time is older, or the same with a lower key. The key
 * is compared as text, as a page of mixed entries orders them.
 */
export function olderThanCursor(
  time: SQL<number>,
  key: { readonly prefix: string; readonly id: SQLiteColumn },
  cursor: { readonly at: number; readonly key: string },
): SQL {
  return sql`(${time} < ${cursor.at} or (${time} = ${cursor.at} and (${key.prefix} || ${key.id}) < ${cursor.key}))`;
}

/**
 * `column`, with `value` where it is null, to order and page by. The value is
 * written into the SQL rather than bound, as an index on the same expression
 * is used only for the same text.
 */
export function emptyAs(column: SQLiteColumn, value: number | ""): SQL {
  return sql`coalesce(${column}, ${sql.raw(value === "" ? "''" : String(value))})`;
}

/** A company's name, or its domain without one, in any case: how a list of companies by name stands. */
export const companyByName: SQL = sql`coalesce(${companies.name}, ${companies.domain}) collate nocase`;

/** One column a list is ordered by. Its values must never be null: a comparison with null matches no row. */
export interface OrderColumn {
  readonly column: SQL | SQLiteColumn;
  readonly descending: boolean;
}

/**
 * Keyset paging (CR-208): the rows that come after `values` in this order.
 * The last column must be unique, so that no row is skipped or repeated.
 * Columns that all go one way are compared as one row value, which an index
 * on them answers directly; when they go both ways, the first column bounds
 * the read and the rest is compared column by column.
 */
export function rowsAfter(
  order: readonly OrderColumn[],
  values: readonly (string | number)[],
): SQL | undefined {
  const parts = order.map((each, index) => ({ ...each, value: values[index] ?? "" }));
  const [first] = parts;
  if (first === undefined) return undefined;
  const beyond = (descending: boolean) => sql.raw(descending ? "<" : ">");
  if (parts.every(({ descending }) => descending === first.descending)) {
    const columns = sql.join(
      parts.map(({ column }) => sql`${column}`),
      sql`, `,
    );
    const bounds = sql.join(
      parts.map(({ value }) => sql`${value}`),
      sql`, `,
    );
    const after = sql`(${columns}) ${beyond(first.descending)} (${bounds})`;
    // SQLite finds a row value's place in an index only when its first part is a plain column.
    return first.column instanceof SQL
      ? sql`(${first.column} ${beyond(first.descending)}= ${first.value} and ${after})`
      : after;
  }
  const after = parts.reduceRight<SQL>(
    (rest, { column, descending, value }) =>
      sql`(${column} ${beyond(descending)} ${value} or (${column} = ${value} and ${rest}))`,
    sql`0`,
  );
  return sql`(${first.column} ${beyond(first.descending)}= ${first.value} and ${after})`;
}

/**
 * Whether the company in `company` (a `co_` id column of a row whose
 * workspace is in `workspace`) has the site signal `code` present (or, with
 * `present` false, absent) in the latest research run that observed it
 * (CR-141, `site_signals`). A company never observed matches neither. An own
 * signal is asked for at its current version (CR-180); the catalog's are 0.
 */
export function siteSignalIs(
  company: SQLiteColumn,
  workspace: SQLiteColumn,
  code: string,
  present: boolean,
  version = 0,
): SQL {
  return sql`${company} in (select s.company_id from site_signals s where s.workspace_id = ${workspace} and s.code = ${code} and s.version = ${version} and s.present = ${present ? 1 : 0} and s.run = (select max(t.run) from site_signals t where t.workspace_id = s.workspace_id and t.company_id = s.company_id and t.code = s.code and t.version = s.version))`;
}

/**
 * Whether a `site_signals` row is its company's latest observation of its
 * signal: no later run of the company observed the same code (CR-141) at the
 * same version (CR-180).
 */
export function isLatestSiteSignal(
  run: SQLiteColumn,
  workspace: SQLiteColumn,
  company: SQLiteColumn,
  code: SQLiteColumn,
  version: SQLiteColumn,
): SQL {
  return sql`${run} = (select max(t.run) from site_signals t where t.workspace_id = ${workspace} and t.company_id = ${company} and t.code = ${code} and t.version = ${version})`;
}

/** What a saved attribute value (CR-261) must be: any at all, exactly this, text holding this, or a number in a range. */
export type AttributeTest =
  | { readonly kind: "any" }
  | { readonly kind: "is"; readonly value: string | number | boolean }
  | { readonly kind: "contains"; readonly text: string }
  | {
      readonly kind: "between";
      readonly atLeast: number | undefined;
      readonly atMost: number | undefined;
    };

function attributeTestSql(test: AttributeTest): SQL {
  const value = sql`json_extract(v.value, '$')`;
  switch (test.kind) {
    case "any":
      return sql`1`;
    case "is":
      return sql`${value} = ${typeof test.value === "boolean" ? Number(test.value) : test.value}`;
    case "contains":
      return sql`instr(lower(${value}), lower(${test.text})) > 0`;
    case "between":
      return sql.join(
        [
          ...(test.atLeast === undefined ? [] : [sql`${value} >= ${test.atLeast}`]),
          ...(test.atMost === undefined ? [] : [sql`${value} <= ${test.atMost}`]),
        ],
        sql` and `,
      );
  }
}

/** Whether the record in `entity` holds a value of attribute `attributeId` that passes `test` (CR-261). */
export function attributeValueIs(
  entity: SQLiteColumn,
  workspace: SQLiteColumn,
  attributeId: string,
  test: AttributeTest,
): SQL {
  return sql`${entity} in (select v.entity_id from attribute_values v where v.workspace_id = ${workspace} and v.attribute_id = ${attributeId} and ${attributeTestSql(test)})`;
}

/** Whether the record in `entity` holds no value of attribute `attributeId` (CR-261). */
export function attributeNotSet(
  entity: SQLiteColumn,
  workspace: SQLiteColumn,
  attributeId: string,
): SQL {
  return sql`not exists (select 1 from attribute_values v where v.workspace_id = ${workspace} and v.attribute_id = ${attributeId} and v.entity_id = ${entity})`;
}

/** What `id` maps to in `values`, for an insert that takes one value for each row it reads (CR-261). */
export function valueById(id: SQLiteColumn, values: Readonly<Record<string, string>>): SQL {
  return sql`json_extract(${JSON.stringify(values)}, '$."' || ${id} || '"')`;
}

/** Whether research has observed any site signal of the company in `company`: it has read its pages. */
export function hasSiteSignals(company: SQLiteColumn, workspace: SQLiteColumn): SQL {
  return sql`exists (select 1 from site_signals s where s.workspace_id = ${workspace} and s.company_id = ${company})`;
}

/** Whether the company in `company` was ever checked for signal `code` at `version` (CR-180). */
export function siteSignalChecked(
  company: SQLiteColumn,
  workspace: SQLiteColumn,
  code: string,
  version: number,
): SQL {
  return sql`exists (select 1 from site_signals s where s.workspace_id = ${workspace} and s.company_id = ${company} and s.code = ${code} and s.version = ${version})`;
}

/** How many different values a column has over a group: for `aggregate`. */
export function countDistinct(column: SQLiteColumn): SQL<number> {
  return sql<number>`count(distinct ${column})`;
}

/**
 * Whether every item of `column`, a JSON array of texts, is one of `values`
 * (bound as one JSON parameter): a task's tools among an agent's (CR-185).
 */
export function allAmong(column: SQLiteColumn, values: readonly string[]): SQL {
  return sql`not exists (select 1 from json_each(${column}) needed where needed.value not in (select value from json_each(${JSON.stringify(values)})))`;
}

/** `value` compared with a number: for the counts of `ScopedRepository.count` in a filter. */
export function lessThan(value: SQL<number>, limit: number): SQL {
  return sql`${value} < ${limit}`;
}

/** One more than the largest `column` of the rows a subquery reads, 1 for none: `next(repository.first(...))`. */
export function nextAfter(largest: SQL): SQL<number> {
  return sql<number>`coalesce(${largest}, 0) + 1`;
}

/** Another column's value, for a change that copies it. */
export function valueOf(column: SQLiteColumn): SQL {
  return sql`${column}`;
}
