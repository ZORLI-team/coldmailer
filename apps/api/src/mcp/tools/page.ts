/**
 * The page of a list a tool answers (CR-212): the same fields on every list
 * tool, passed on as the routes take them (docs/ARCHITECTURE.md, Lists).
 */
import { LIST_PAGE_SIZE_MAX } from "@ce/core/constants";
import { z } from "zod";
import type { ItemFields } from "../../http/lists/fields.ts";

export const cursorField = z
  .string()
  .optional()
  .describe("The `nextCursor` of the previous page. Null there means it was the last one.");

const limitField = z
  .number()
  .int()
  .min(1)
  .max(LIST_PAGE_SIZE_MAX)
  .optional()
  .describe("How many items a page has.");

/**
 * A page of items that are whole, or cut to the fields asked for. The names
 * are the route's own, so an agent need not guess one the route refuses (CR-239).
 */
export const pageFields = ({ names }: Pick<ItemFields, "names">) => ({
  cursor: cursorField,
  limit: limitField,
  fields: z
    .string()
    .optional()
    .describe(
      `Only these fields of each item, separated by commas, for a shorter answer. Leave it out for all. The names there are: ${names.map((name) => `\`${name}\``).join(", ")}.`,
    ),
});

interface PageInput {
  cursor?: string | undefined;
  limit?: number | undefined;
  fields?: string | undefined;
}

/** The page's part of a list route's query, from a tool's input. */
export const pageQuery = ({ cursor, limit, fields }: PageInput) => ({ cursor, limit, fields });
