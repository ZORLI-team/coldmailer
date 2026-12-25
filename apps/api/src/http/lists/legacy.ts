/**
 * The paging fields lists had before `cursor` (CR-209): `before` or `after`
 * with values of the last row, `offset`, or `page`, and `next` in the
 * answer. They keep working as they did; the API's document marks them as
 * replaced by `cursor` and `nextCursor`.
 */
import { z } from "@hono/zod-openapi";
import type { Position } from "./cursor.ts";

export type LegacyValue = string | number;

export interface LegacyPaging<Value extends LegacyValue = LegacyValue> {
  /** The query field, such as `before`. */
  readonly field: string;
  readonly schema: z.ZodType<Value | undefined>;
  /** Whether it counts rows, so that a page read with `cursor` has no such number. */
  readonly counts: boolean;
  /** Where the page a caller asks for starts. */
  start(value: Value | undefined, limit: number): { position?: Position; offset?: number };
  /** The `next` of a page that ends at `last`. */
  next(last: Position, value: Value | undefined, limit: number): Value;
}

const replaced = <Value extends LegacyValue>(schema: z.ZodType<Value>) =>
  schema.optional().openapi({
    description: "The `next` of the previous page. `cursor` replaces it.",
    deprecated: true,
  });

/** `field` holds the last row's value in the first column of the order, such as its id. */
export const afterValue = <Value extends LegacyValue>(
  field: string,
  schema: z.ZodType<Value>,
): LegacyPaging<Value> => ({
  field,
  schema: replaced(schema),
  counts: false,
  start: (value) => (value === undefined ? {} : { position: [value] }),
  // The column's values are what `schema` describes.
  next: ([first]) => first as Value,
});

/** `field` holds the last row's values in the whole order as one text, which `read` takes apart. */
export const afterText = (
  field: string,
  schema: z.ZodType<string>,
  read: (value: string) => Position,
  write: (last: Position) => string,
): LegacyPaging<string> => ({
  field,
  schema: replaced(schema),
  counts: false,
  start: (value) => (value === undefined ? {} : { position: read(value) }),
  next: write,
});

/** `offset`: how many rows to skip. */
export const BY_OFFSET: LegacyPaging<number> = {
  field: "offset",
  schema: replaced(z.coerce.number().int().nonnegative()),
  counts: true,
  start: (value = 0) => ({ offset: value }),
  next: (_last, value = 0, limit) => value + limit,
};

/** `page`: the page's number, from 1. */
export const BY_PAGE: LegacyPaging<number> = {
  field: "page",
  schema: replaced(z.coerce.number().int().positive()),
  counts: true,
  start: (value = 1, limit) => ({ offset: (value - 1) * limit }),
  next: (_last, value = 1) => value + 1,
};
