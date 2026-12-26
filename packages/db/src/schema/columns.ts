/**
 * Columns every scoped table shares (CL-DATA-02). `workspace_id` is null for
 * instance-wide rows (instance settings, instance secrets, platform events);
 * the scoped repository filters on it for every read, update and delete.
 * Times are Unix epoch milliseconds.
 */
import { integer, text } from "drizzle-orm/sqlite-core";

export function scopeColumns() {
  return {
    workspaceId: text("workspace_id"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  };
}

/**
 * The stage a person or company was at when it was last worked out (CR-230),
 * for counting and filtering by it. Triggers note in `place_marks` whose
 * place may have changed and `refreshPlaces` works those out again: read
 * `personPlace()` and `companyPlace()` for a row on screen.
 */
export const stageColumn = () => ({ stage: text("stage") });
