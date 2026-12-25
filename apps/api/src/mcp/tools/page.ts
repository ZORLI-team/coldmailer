/**
 * The page of a list a tool answers (CR-212): the same fields on every list
 * tool, passed on as the routes take them (docs/ARCHITECTURE.md, Lists).
 */
import { LIST_PAGE_SIZE_MAX } from "@ce/core/constants";
import { z } from "zod";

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

/** A page of items that are whole, or cut to the fields asked for. */
export const pageFields = {
  cursor: cursorField,
  limit: limitField,
  fields: z
    .string()
    .optional()
    .describe(
      "Only these fields of each item, separated by commas, such as `id,name`, for a shorter answer. Leave it out for all.",
    ),
};

interface PageInput {
  cursor?: string | undefined;
  limit?: number | undefined;
  fields?: string | undefined;
}

/** The page's part of a list route's query, from a tool's input. */
export const pageQuery = ({ cursor, limit, fields }: PageInput) => ({ cursor, limit, fields });
