/**
 * Reading one page of a list (CR-208): the caller's query says which rows
 * and in what order, the feature adds what the caller may see:
 *
 *     const read = listRead(OFFERS, query);
 *     const { rows, ...next } = await readPage(workspace, offers, read, mine);
 *     return c.json({ items: rows.map(view), ...next }, 200);
 *
 * A list that is more than one query uses `position` and `limit`, and hands
 * its rows to `pageOf`.
 */
import { AppError } from "@ce/core/errors";
import {
  and,
  asc,
  countAll,
  desc,
  emptyAs,
  rowsAfter,
  type Row,
  type ScopedRepository,
  type ScopedTable,
  type SelectOptions,
  type SQL,
  type SQLiteColumn,
} from "@ce/db";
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
  /** How many rows match on all pages, when the caller asked. */
  readonly total?: number;
}

export interface ListRead<Next extends LegacyValue = LegacyValue> extends Required<
  Pick<SelectOptions, "orderBy" | "limit" | "offset">
> {
  /** The caller's filters, and only what comes after the last page. */
  readonly where: SQL | undefined;
  /** The caller's filters on every page, when they asked for the total; null otherwise. */
  readonly counted: { readonly where: SQL | undefined } | null;
  /** Where the last page ended, for a list that is not one query; null on the first. */
  readonly position: Position | null;
  /** The page in rows read with `limit`, which asks for one more to see whether another follows. */
  pageOf<Row extends object>(rows: readonly Row[]): Page<Row, Next>;
}

function positionValue(
  row: object,
  { field, elseField, emptyAs: empty }: OrderKey,
): string | number {
  const fields = row as Readonly<Record<string, unknown>>;
  const value = fields[field] ?? (elseField === undefined ? empty : fields[elseField]);
  if (typeof value === "string" || typeof value === "number") return value;
  throw new TypeError(`A list is ordered by ${field}, which its row does not hold.`);
}

export function listRead<
  Name extends string,
  Filters extends Record<string, ListFilter>,
  Next extends LegacyValue,
>(
  { sorts, defaultSort, filters, legacy, countable }: ListDefinition<Name, Filters, Next>,
  query: ListQuery<Name>,
): ListRead<Next> {
  const { sort = defaultSort, limit, cursor } = query;
  const reversed = sort.startsWith("-");
  const name = (reversed ? sort.slice(1) : sort) as Name;
  const order = sorts[name].map((key) => ({
    key,
    column:
      key.emptyAs === undefined ? key.column : emptyAs(key.column as SQLiteColumn, key.emptyAs),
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

  const filtered = and(
    ...Object.entries<ListFilter>(filters).map(([field, filter]) => {
      const value = query[field];
      return value === undefined ? undefined : filter.where(value);
    }),
  );
  return {
    where: and(
      filtered,
      position === null ? undefined : rowsAfter(order.slice(0, position.length), position),
    ),
    counted: countable === true && query["include"] === "total" ? { where: filtered } : null,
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

/** The page of `table` that `read` asks for, of the rows the caller may see (`allowed`). */
export async function readPage<T extends ScopedTable, Next extends LegacyValue>(
  workspace: ScopedRepository,
  table: T,
  read: ListRead<Next>,
  allowed?: SQL,
): Promise<Page<Row<T>, Next>> {
  const { where, orderBy, limit, offset, counted } = read;
  const [rows, counts] = await Promise.all([
    workspace.select(table, { where: and(allowed, where), orderBy, limit, offset }),
    counted === null
      ? null
      : workspace.aggregate(
          table,
          { total: countAll },
          { where: and(allowed, counted.where), groupBy: [table.workspaceId] },
        ),
  ]);
  const page = read.pageOf(rows);
  return counts === null ? page : { ...page, total: counts[0]?.total ?? 0 };
}
