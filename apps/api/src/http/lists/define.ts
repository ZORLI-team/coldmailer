/**
 * What a list offers, said in one place (CR-208): the orders it can be read
 * in and its filters. `listQuery` turns that into the route's query fields
 * (so the API document, the client and the agents' tools follow), and
 * `listRead` turns a caller's query into what the database is asked.
 *
 * An order is offered only when an index answers it, and ends in a unique
 * column, so that no page skips or repeats a row.
 */
import { z } from "@hono/zod-openapi";
import { LIST_CURSOR_MAX_CHARACTERS, LIST_PAGE_SIZE, LIST_PAGE_SIZE_MAX } from "@ce/core/constants";
import type { ItemFields } from "./fields.ts";
import type { LegacyPaging, LegacyValue } from "./legacy.ts";
import type { SQL, SQLiteColumn } from "@ce/db";

/** One column of an order; `field` is its name in the rows the list reads. */
export interface OrderKey {
  readonly field: string;
  /** The row's field that stands in where `field` is null, when `column` says so too. */
  readonly elseField?: string;
  readonly column: SQLiteColumn | SQL;
  readonly descending?: boolean;
  /** Where a row without a value stands: needed for a column that can be null. */
  readonly emptyAs?: number | "";
}

/** A filter: its query field, and the rows a value of it keeps. */
export interface ListFilter<Value = unknown> {
  readonly schema: z.ZodType<Value | undefined>;
  where(value: Value): SQL | undefined;
}

export type SortOf<Name extends string> = Name | `-${Name}`;

export interface ListDefinition<
  Name extends string = string,
  Filters extends Record<string, ListFilter> = Record<string, ListFilter>,
  Next extends LegacyValue = LegacyValue,
> {
  /** Each order as it reads going up; `-<name>` reads it the other way round. */
  readonly sorts: Readonly<Record<Name, readonly OrderKey[]>>;
  readonly defaultSort: NoInfer<SortOf<Name>>;
  readonly filters: Filters;
  /** Whether a caller can ask how many rows match, with `include=total`. */
  readonly countable?: boolean;
  /** Rows a page holds when the caller does not say; LIST_PAGE_SIZE by default. */
  readonly pageSize?: number;
  /** Most rows a caller can ask for; LIST_PAGE_SIZE_MAX by default. */
  readonly pageSizeMax?: number;
  /** The paging field the list had before `cursor`, which callers may still send. */
  readonly legacy?: LegacyPaging<Next>;
}

export function defineList<
  const Name extends string,
  const Filters extends Record<string, ListFilter>,
  Next extends LegacyValue = never,
>(definition: ListDefinition<Name, Filters, Next>): ListDefinition<Name, Filters, Next> {
  return Object.freeze(definition);
}

/** Newest first by id: ids sort by when they were made, and every table has them in an index. */
export const byCreation = (id: SQLiteColumn) => ({ createdAt: [{ field: "id", column: id }] });

type FilterShape<Filters extends Record<string, ListFilter>> = {
  [Key in keyof Filters]: Filters[Key]["schema"];
};

const sortsOf = <Name extends string>(names: readonly Name[]): SortOf<Name>[] =>
  names.flatMap((name): SortOf<Name>[] => [name, `-${name}`]);

/** Zod can't follow an enum whose values are a type parameter, so its type is named here. */
function sortField<Name extends string>(names: readonly Name[], defaultSort: SortOf<Name>) {
  const values: readonly string[] = sortsOf(names);
  return z.enum(values).default(defaultSort).openapi({
    description: "The order; a leading `-` reverses it, so `-createdAt` is newest first.",
  }) as unknown as z.ZodDefault<z.ZodType<SortOf<Name>, SortOf<Name>>>;
}

/** Only the paging fields, for a list whose order its other fields decide. */
export function pagingQuery({
  pageSize = LIST_PAGE_SIZE,
  pageSizeMax = LIST_PAGE_SIZE_MAX,
  legacy,
}: Pick<ListDefinition, "pageSize" | "pageSizeMax" | "legacy">) {
  return {
    ...(legacy !== undefined && { [legacy.field]: legacy.schema }),
    cursor: z.string().min(1).max(LIST_CURSOR_MAX_CHARACTERS).optional().openapi({
      description: "The `nextCursor` of the previous page. Keep the other fields as they were.",
    }),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(pageSizeMax)
      .default(pageSize)
      .openapi({ description: "Rows on the page." }),
  };
}

const include = z.enum(["total"]).optional().openapi({
  description: "`total` also answers how many rows match, on all pages together.",
});

/** The query fields of a list: `request: { query: z.object(listQuery(OFFERS, OFFER_FIELDS)) }`. */
export function listQuery<
  Name extends string,
  Filters extends Record<string, ListFilter>,
  Next extends LegacyValue,
>(definition: ListDefinition<Name, Filters, Next>, item: Pick<ItemFields, "query">) {
  const filters = Object.fromEntries(
    Object.entries(definition.filters).map(([name, { schema }]) => [name, schema]),
  ) as FilterShape<Filters>;
  return {
    ...pagingQuery(definition),
    ...(definition.countable === true && { include }),
    sort: sortField(Object.keys(definition.sorts) as Name[], definition.defaultSort),
    ...filters,
    ...item.query,
  };
}
