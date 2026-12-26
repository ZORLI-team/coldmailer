/**
 * Reading one page of a list (CR-208). A feature asks the database with
 * `where`, `orderBy` and `limit`, next to its own access filters, and hands
 * the rows to `pageOf`:
 *
 *     const read = listRead(OFFERS, query);
 *     const rows = await workspace.select(offers, { ...read, where: and(mine, read.where) });
 *     const page = read.pageOf(rows);
 */
import { and, asc, desc, emptyAs, rowsAfter, type SQL } from "@ce/db";
import { decodeCursor, encodeCursor } from "./cursor.ts";
import type { ListDefinition, ListFilter, OrderKey, SortOf } from "./define.ts";

export interface ListQuery<Name extends string = string> {
  readonly cursor?: string | undefined;
  readonly limit: number;
  readonly sort: SortOf<Name>;
}

export interface Page<Row> {
  readonly rows: Row[];
  /** The cursor of the page after this one, or null when this is the last. */
  readonly nextCursor: string | null;
}

export interface ListRead {
  /** The caller's filters, and only what comes after the cursor. */
  readonly where: SQL | undefined;
  readonly orderBy: readonly SQL[];
  /** One row more than the page holds: it tells whether another page follows. */
  readonly limit: number;
  pageOf<Row extends object>(rows: readonly Row[]): Page<Row>;
}

function positionValue(row: object, { field, emptyAs: empty }: OrderKey): string | number {
  const value = (row as Readonly<Record<string, unknown>>)[field] ?? empty;
  if (typeof value === "string" || typeof value === "number") return value;
  throw new TypeError(`A list is ordered by ${field}, which its row does not hold.`);
}

export function listRead<Name extends string, Filters extends Record<string, ListFilter>>(
  definition: ListDefinition<Name, Filters>,
  query: ListQuery<Name> & Readonly<Record<string, unknown>>,
): ListRead {
  const { sort, limit, cursor } = query;
  const reversed = sort.startsWith("-");
  const name = (reversed ? sort.slice(1) : sort) as Name;
  const order = definition.sorts[name].map((key) => ({
    key,
    column: key.emptyAs === undefined ? key.column : emptyAs(key.column, key.emptyAs),
    descending: (key.descending ?? false) !== reversed,
  }));
  const kept = Object.entries<ListFilter>(definition.filters).map(([field, filter]) => {
    const value = query[field];
    return value === undefined ? undefined : filter.where(value);
  });
  return {
    where: and(
      ...kept,
      cursor === undefined ? undefined : rowsAfter(order, decodeCursor(cursor, sort, order.length)),
    ),
    orderBy: order.map(({ column, descending }) => (descending ? desc(column) : asc(column))),
    limit: limit + 1,
    pageOf: (rows) => {
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        rows: page,
        nextCursor:
          rows.length > limit && last !== undefined
            ? encodeCursor(
                sort,
                order.map(({ key }) => positionValue(last, key)),
              )
            : null,
      };
    },
  };
}
