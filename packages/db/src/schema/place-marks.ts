/**
 * Whose place may have changed since it was last worked out (CR-230): a
 * person, a company (and everyone at it), an enrolment (its person), a
 * sequence (its running enrolments) or a do-not-contact domain. The triggers
 * of migration 0082 write them beside the change, in its transaction;
 * `refreshPlaces` works the places out and removes them.
 */
import { primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const placeMarks = sqliteTable(
  "place_marks",
  {
    ...scopeColumns(),
    kind: text("kind", {
      enum: ["company", "contact", "domain", "enrollment", "sequence"],
    }).notNull(),
    id: text("id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.kind, table.id] })],
);
