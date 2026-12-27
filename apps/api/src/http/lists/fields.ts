/**
 * Choosing the fields of a list's items (CR-211): `?fields=name,status`. The
 * names come from the item's own schema, so the API document, the client and
 * the agents' tools list them. What names an item (`id`) is always answered.
 * The database reads only the columns the chosen fields are made of, and the
 * route skips the lookups nobody asked for (`read.wants("persona")`).
 */
import { z } from "@hono/zod-openapi";
import type { Row, ScopedTable } from "@ce/db";

type Column<Table extends ScopedTable> = Extract<keyof Row<Table>, string>;
/** Every column: for a field made by code that may read any of them. */
export const ANY_COLUMN = "*";

/** What the caller chose; everything, when they did not say. */
export interface Chosen {
  /** Whether any of these fields is answered. */
  readonly wants: (...fields: readonly string[]) => boolean;
  /** The columns to read besides those of the order, or null for all of them. */
  readonly columns: readonly string[] | null;
  /** The items with only the chosen fields; typed whole, as the API document describes them. */
  readonly trim: <Item extends object>(items: readonly Item[]) => Item[];
}

export interface ItemFields {
  /** The names a caller may choose from. */
  readonly names: readonly string[];
  /** The query field. */
  readonly query: { readonly fields: z.ZodType<string[] | undefined> };
  of(chosen: readonly string[] | undefined): Chosen;
}

export const EVERY_FIELD: Chosen = Object.freeze({
  wants: () => true,
  columns: null,
  trim: <Item extends object>(items: readonly Item[]) => [...items],
});

const listed = (given: unknown): unknown =>
  (Array.isArray(given) ? given : [given]).flatMap((each: unknown) =>
    typeof each === "string" ? each.split(",").map((name) => name.trim()) : [each],
  );

interface FieldOptions<Shape, Table extends ScopedTable> {
  /** The fields that name an item; `id` when left out. */
  readonly always?: readonly Extract<keyof Shape, string>[];
  /** The table the items are read from, when each is one row of it. */
  readonly table?: Table;
  /** The columns the item's view cannot do without, whatever is chosen, such as times it writes out. */
  readonly needs?: readonly Column<Table>[];
  /** The columns of each field that is not simply the column of its name; none for a lookup by id. */
  readonly columns?: {
    readonly [Name in keyof Shape]?: readonly (Column<Table> | typeof ANY_COLUMN)[];
  };
}

export function itemFields<Shape extends z.ZodRawShape, Table extends ScopedTable>(
  item: z.ZodObject<Shape>,
  { always: given, table, needs = [], columns }: FieldOptions<Shape, Table> = {},
): ItemFields {
  const always: readonly string[] = given ?? ["id"];
  const names = Object.keys(item.shape);
  const madeOf = new Map(Object.entries<readonly string[] | undefined>(columns ?? {}));
  const columnsOf = (name: string): readonly string[] => madeOf.get(name) ?? [name];
  const missing =
    table === undefined
      ? undefined
      : names.flatMap(columnsOf).find((column) => column !== ANY_COLUMN && !(column in table));
  if (missing !== undefined)
    throw new TypeError(`Say which columns the list's field ${missing} is made of.`);

  const fields = z
    .preprocess(
      (given) => (given === undefined ? undefined : listed(given)),
      z.array(z.enum(names)).min(1).max(names.length).optional(),
    )
    .meta({
      description: `Only these fields of each item, separated by commas or repeated; ${always.map((name) => `\`${name}\``).join(" and ")} always come${always.length === 1 ? "s" : ""} too. All of them when left out.`,
    });

  return Object.freeze({
    names,
    query: { fields },
    of(chosen: readonly string[] | undefined): Chosen {
      if (chosen === undefined) return EVERY_FIELD;
      const kept = new Set<string>([...always, ...chosen]);
      const read = [...new Set([...needs, ...[...kept].flatMap(columnsOf)])];
      return {
        wants: (...asked) => asked.some((name) => kept.has(name)),
        columns: table === undefined || read.includes(ANY_COLUMN) ? null : read,
        // The one place an item is less than its type says: the caller chose so.
        trim: <Item extends object>(items: readonly Item[]) =>
          items.map(
            (each) =>
              Object.fromEntries(Object.entries(each).filter(([name]) => kept.has(name))) as Item,
          ),
      };
    },
  });
}
