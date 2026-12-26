/**
 * `?archived=true` on the lists of offers, personas, sequences and companies
 * (CR-123, FLOW-9). Kept apart from the routes, so a list imports only this.
 */
import { z } from "@hono/zod-openapi";
import { isNotNull, isNull, type SQLiteColumn } from "@ce/db";
import type { ListFilter } from "../../http/lists/index.ts";

const archived = z
  .enum(["true", "false"])
  .default("false")
  .openapi({ description: "`true` lists the archived items instead of the others." });

/** The query field, for a list that is not paged. */
export const archivedQuery = { archived };

/** Whether a list asked for its archived items. */
export const wantsArchived = (query: { archived: "true" | "false" }): boolean =>
  query.archived === "true";

/** Lists what is not archived, or with `true` what is; `column` holds when it was. */
export const archivedFilter = (column: SQLiteColumn): ListFilter<"true" | "false"> => ({
  schema: archived,
  where: (value) => (value === "true" ? isNotNull(column) : isNull(column)),
});
