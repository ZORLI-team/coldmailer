/**
 * SQL expressions features use in the filters and changes of scoped queries,
 * so no feature writes SQL of its own (AC-F004-2). Each one is worked out by
 * D1 inside the statement it is part of.
 */
import { sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

/** `column + delta`, for counters changed inside a batch's transaction. */
export function increment(column: SQLiteColumn, delta: number): SQL<number> {
  return sql<number>`${column} + ${delta}`;
}

/**
 * `column in (the values)`, with the values bound as one JSON parameter, so
 * a list of any length stays within D1's limit of bound parameters.
 */
export function inJsonList(column: SQLiteColumn, values: readonly string[]): SQL {
  return sql`${column} in (select value from json_each(${JSON.stringify(values)}))`;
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
