/**
 * `?archived=true` on the lists of offers, personas, sequences and companies
 * (CR-123, FLOW-9). Kept apart from the routes, so a list imports only this.
 */
import { z } from "@hono/zod-openapi";

/** The query field: `true` lists the archived items instead of the others. */
export const archivedQuery = {
  archived: z
    .enum(["true", "false"])
    .optional()
    .openapi({ description: "`true` lists the archived items instead of the others." }),
};

/** Whether a list asked for its archived items. */
export function wantsArchived(query: { archived?: "true" | "false" | undefined }): boolean {
  return query.archived === "true";
}
