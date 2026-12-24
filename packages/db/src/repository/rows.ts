/** The shapes of scoped tables, their rows and what the scoped repository's queries take. */
import type { InferInsertModel, InferSelectModel, SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";

/** A table with `workspace_id`, `created_at` and `updated_at` (CL-DATA-02). */
export type ScopedTable = SQLiteTable & {
  workspaceId: SQLiteColumn;
  createdAt: SQLiteColumn;
  updatedAt: SQLiteColumn;
};

export type ScopeField = "workspaceId" | "createdAt" | "updatedAt";
export const SCOPE_FIELDS: readonly string[] = ["workspaceId", "createdAt", "updatedAt"];

/** A row to insert: the repository sets the workspace and timestamps. */
export type NewRow<T extends ScopedTable> = {
  [
    Key in keyof InferInsertModel<T> as Key extends ScopeField ? never : Key
  ]: InferInsertModel<T>[Key];
};
/** A row to insert whose values may be SQL expressions, worked out by D1 inside the statement. */
export type InsertRow<T extends ScopedTable> = {
  [Key in keyof NewRow<T>]: NewRow<T>[Key] | SQL;
};
/**
 * Columns to change: the workspace and creation time never change. A value
 * may be an SQL expression, worked out by D1 inside the batch's transaction
 * (counters, values read from other rows of the same workspace).
 */
export type RowChanges<T extends ScopedTable> = {
  [Key in keyof NewRow<T>]?: NewRow<T>[Key] | SQL;
};
export type Row<T extends ScopedTable> = InferSelectModel<T>;

/** The value an aggregate field reads: a column's type, or the type given to `sql<T>`. */
export type AggregateValue<Field> =
  Field extends SQL<infer Value>
    ? Value
    : Field extends SQLiteColumn
      ? Field["_"]["notNull"] extends true
        ? Field["_"]["data"]
        : Field["_"]["data"] | null
      : never;

export interface SelectOptions {
  where?: SQL | undefined;
  orderBy?: readonly (SQL | SQLiteColumn)[];
  limit?: number;
  offset?: number;
}

export interface InsertOptions {
  /** Skip rows that would break a unique index instead of failing (`ON CONFLICT DO NOTHING`). */
  ignoreConflicts?: boolean;
}
