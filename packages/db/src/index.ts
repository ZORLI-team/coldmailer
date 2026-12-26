/**
 * `@ce/db`: the schema, `createDatabase(env.DB)` and the workspace-scoped
 * repository. The raw Drizzle client is never exported (AC-F004-2); filters
 * are built with the operators re-exported here.
 */
export * from "./repository/index.ts";
export * from "./schema/index.ts";
export {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  not,
  notInArray,
  or,
} from "drizzle-orm";
export type { SQL } from "drizzle-orm";
export type { SQLiteColumn } from "drizzle-orm/sqlite-core";
