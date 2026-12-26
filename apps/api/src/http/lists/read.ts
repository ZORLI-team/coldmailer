/**
 * Reading one page of a list (CR-208). A feature asks the database with
 * `where`, `orderBy`, `limit` and `offset`, next to its own access filters,
 * and hands the rows to `pageOf`:
 *
 *     const read = listRead(OFFERS, query);
 *     const rows = await workspace.select(offers, { ...read, where: and(mine, read.where) });
 *     const { rows: page, ...next } = read.pageOf(rows);
 *     return c.json({ items: page.map(view), ...next }, 200);
 */
import { AppError } from "@ce/core/errors";
import { and, asc, desc, emptyAs, rowsAfter, type SelectOptions, type SQL } from "@ce/db";
import { decodeCursor, encodeCursor, type Position } from "./cursor.ts";
import type { ListDefinition, ListFilter, OrderKey, SortOf } from "./define.ts";
import { LIST_ERRORS } from "./errors.ts";
import type { LegacyValue } from "./legacy.ts";

export type ListQuery<Name extends string = string> = {
  readonly cursor?: string | undefined;
  readonly limit: number;
  /** The list's own order when left out. */
  readonly sort?: SortOf<Name> | undefined;
} & Readonly<Record<string, unknown>>;

/** A page's rows, and what the answer says about the next one. */
export interface Page<Row, Next extends LegacyValue = LegacyValue> {
  readonly rows: Row[];
  /** What the list answered before `nextCursor`; see `listAnswer`. */
  readonly next: Next | null;
  /** The cursor of the page after this one, or null when this is the last. */
  readonly nextCursor: string | null;
}

export interface ListRead<Next extends LegacyValue = LegacyValue> extends Required<
  Pick<SelectOptions, "orderBy" | "limit" | "offset">
> {
  /** The caller's filters, and only what comes after the last page. */
  readonly where: SQL | undefined;
  /** Where the last page ended, for a list that is not one query; null on the first. */
  readonly position: Position | null;
  /** The page in rows read with `limit`, which asks for one more to see whether another follows. */
  pageOf<Row extends object>(rows: readonly Row[]): Page<Row, Next>;
}

function positionValue(row: object, { field, emptyAs: empty }: OrderKey): string | number {
  const value = (row as Readonly<Record<string, unknown>>)[field] ?? empty;
  if (typeof value === "string" || typeof value === "number") return value;
  throw new TypeError(`A list is ordered by ${field}, which its row does not hold.`);
}

export function listRead<
  Name extends string,
  Filters extends Record<string, ListFilter>,
  Next extends LegacyValue,
>(
  { sorts, defaultSort, filters, legacy }: ListDefinition<Name, Filters, Next>,
  query: ListQuery<Name>,
): ListRead<Next> {
  const { sort = defaultSort, limit, cursor } = query;
  const reversed = sort.startsWith("-");
  const name = (reversed ? sort.slice(1) : sort) as Name;
  const order = sorts[name].map((key) => ({
    key,
    column: key.emptyAs === undefined ? key.column : emptyAs(key.column, key.emptyAs),
    descending: (key.descending ?? false) !== reversed,
  }));

  const inOldOrder = sort === defaultSort;
  const old = legacy === undefined ? undefined : (query[legacy.field] as Next | undefined);
  if (cursor === undefined && old !== undefined && !inOldOrder)
    throw new AppError(LIST_ERRORS.cursorInvalid, { details: { field: legacy?.field ?? "sort" } });
  const start =
    cursor === undefined
      ? (legacy?.start(old, limit) ?? {})
      : { position: decodeCursor(cursor, sort, order.length) };
  const position = start.position ?? null;

  const kept = Object.entries<ListFilter>(filters).map(([field, filter]) => {
    const value = query[field];
    return value === undefined ? undefined : filter.where(value);
  });
  return {
    where: and(
      ...kept,
      position === null ? undefined : rowsAfter(order.slice(0, position.length), position),
    ),
    orderBy: order.map(({ column, descending }) => (descending ? desc(column) : asc(column))),
    limit: limit + 1,
    offset: "offset" in start ? (start.offset ?? 0) : 0,
    position,
    pageOf: (rows) => {
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      if (rows.length <= limit || last === undefined)
        return { rows: page, next: null, nextCursor: null };
      const end = order.map(({ key }) => positionValue(last, key));
      const hasNext = inOldOrder && !(legacy?.counts === true && cursor !== undefined);
      return {
        rows: page,
        next: hasNext ? (legacy?.next(end, old, limit) ?? null) : null,
        nextCursor: encodeCursor(sort, end),
      };
    },
  };
}
