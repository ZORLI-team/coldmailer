/**
 * The `select` of an `insert ... select` (CR-185): every column of `table` in
 * its own order, each a column of `source`, an SQL expression, a fixed value
 * (encoded as its column stores it) or null.
 */
import { Column, getTableColumns, is, sql, SQL } from "drizzle-orm";
import type { ScopedTable } from "./rows.ts";

export function rowsFrom(
  table: ScopedTable,
  source: ScopedTable,
  given: Readonly<Record<string, unknown>>,
  where: SQL,
): SQL {
  const cells = Object.entries(getTableColumns(table)).map(([key, column]) => {
    const value = given[key] ?? null;
    if (value === null) return sql`null`;
    return is(value, SQL) || is(value, Column) ? sql`${value}` : sql`${sql.param(value, column)}`;
  });
  return sql`select ${sql.join(cells, sql`, `)} from ${source} where ${where}`;
}
