/**
 * The filters lists are made of (CR-208). A repeated field means any of its
 * values (`?status=active&status=paused`); different fields must all match.
 */
import { z } from "@hono/zod-openapi";
import { LIST_FILTER_VALUES_MAX, SEARCH_QUERY_MAX_CHARACTERS } from "@ce/core/constants";
import { containsAny, eq, gte, inJsonList, lt, or, type SQL, type SQLiteColumn } from "@ce/db";
import type { ListFilter } from "./define.ts";

/** A field whose values `value` describes, given once or more; `where` keeps the rows of any of them. */
export function anyWhere<Value extends string>(
  value: z.ZodType<Value>,
  description: string,
  where: (values: readonly Value[]) => SQL | undefined,
): ListFilter<Value | Value[]> {
  return {
    schema: z
      .union([value, z.array(value).min(1).max(LIST_FILTER_VALUES_MAX)])
      .optional()
      .openapi({ description: `${description} Repeat it for any of several.` }),
    where: (given) => where(Array.isArray(given) ? given : [given]),
  };
}

/** Rows whose `column` holds any of the values given. */
export const anyOf = <Value extends string>(
  column: SQLiteColumn,
  value: z.ZodType<Value>,
  description: string,
): ListFilter<Value | Value[]> =>
  anyWhere(value, description, (values) => {
    const [only, ...more] = values;
    // One value keeps the order of the index; a list of them is one bound value.
    return only !== undefined && more.length === 0 ? eq(column, only) : inJsonList(column, values);
  });

/** Rows whose `column` holds the one value given. */
export const equals = (
  column: SQLiteColumn,
  schema: z.ZodType<string | undefined>,
): ListFilter<string> => ({ schema, where: (value) => eq(column, value) });

/** `q`: rows with the words in any of `columns`, in any case. It reads every row, so no index answers it. */
export const containing = (
  columns: readonly SQLiteColumn[],
  description: string,
): ListFilter<string> => ({
  schema: z
    .string()
    .trim()
    .min(1)
    .max(SEARCH_QUERY_MAX_CHARACTERS)
    .optional()
    .openapi({ description, example: "copperleaf" }),
  where: (words) => or(...columns.map((column) => containsAny(column, [words]))),
});

const time = z.coerce.number().int().nonnegative().optional();

/** `<field>Since`: rows whose time is this one (ms since the epoch) or later. */
export const since = (column: SQLiteColumn, description: string): ListFilter<number> => ({
  schema: time.openapi({ description }),
  where: (from) => gte(column, from),
});

/** `<field>Until`: rows whose time is before this one (ms since the epoch). */
export const until = (column: SQLiteColumn, description: string): ListFilter<number> => ({
  schema: time.openapi({ description }),
  where: (to) => lt(column, to),
});
