/**
 * The filters lists are made of (CR-208). A repeated field means any of its
 * values (`?status=active&status=paused`); different fields must all match.
 */
import { z } from "@hono/zod-openapi";
import { LIST_FILTER_VALUES_MAX } from "@ce/core/constants";
import { eq, gte, inJsonList, lt, type SQLiteColumn } from "@ce/db";
import type { ListFilter } from "./define.ts";

/** Rows whose `column` holds any of the values given. */
export function anyOf<Value extends string>(
  column: SQLiteColumn,
  value: z.ZodType<Value>,
  description: string,
): ListFilter<Value[]> {
  const values = z.array(value).min(1).max(LIST_FILTER_VALUES_MAX);
  return {
    schema: z
      .preprocess((given) => (typeof given === "string" ? [given] : given), values.optional())
      .openapi({ description: `${description} Repeat it for any of several.` }),
    where: (given) => {
      const [only, ...more] = given;
      // One value keeps the order of the index; a list of them is one bound value.
      return only !== undefined && more.length === 0 ? eq(column, only) : inJsonList(column, given);
    },
  };
}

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
