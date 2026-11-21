/**
 * Every table of the schema that holds workspace rows (`workspace_id`,
 * `created_at`, `updated_at`), by its SQL name, for the workspace export
 * (F-052, T-065). Instance-wide tables share the columns and are listed
 * too; their rows have a null workspace and a workspace's repository never
 * reads them.
 */
import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "../schema/index.ts";
import type { ScopedTable } from "./scoped-repository.ts";

export interface NamedTable {
  readonly name: string;
  readonly table: ScopedTable;
}

function isScoped(value: unknown): value is ScopedTable {
  return (
    is(value, SQLiteTable) && "workspaceId" in value && "createdAt" in value && "updatedAt" in value
  );
}

/** The scoped tables, sorted by name. */
export function workspaceTables(): readonly NamedTable[] {
  return Object.values(schema)
    .filter(isScoped)
    .map((table) => ({ name: getTableName(table), table }))
    .sort((left, right) => left.name.localeCompare(right.name));
}
