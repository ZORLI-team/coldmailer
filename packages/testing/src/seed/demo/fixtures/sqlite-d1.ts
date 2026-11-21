/**
 * A D1 stand-in for Node tests: an in-memory SQLite database (node:sqlite)
 * with the committed migrations applied, answering the calls Drizzle's D1
 * driver makes (`prepare().bind()` then `all`, `raw` or `run`, and `batch`
 * as one transaction). The script's own test checks the same seed against
 * Wrangler's real local D1.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const MIGRATIONS = join(import.meta.dirname, "../../../../../db/migrations");

type Params = SQLInputValue[];

function statement(db: DatabaseSync, sql: string, params: Params) {
  const rows = () => db.prepare(sql).all(...params);
  return {
    bind: (...next: Params) => statement(db, sql, next),
    all: () => Promise.resolve({ results: rows(), success: true, meta: {} }),
    raw: () => Promise.resolve(rows().map((row) => Object.values(row))),
    first: () => Promise.resolve(rows()[0] ?? null),
    run: () => {
      const result = db.prepare(sql).run(...params);
      return Promise.resolve({ results: [], success: true, meta: { changes: result.changes } });
    },
    rows,
  };
}

type Statement = ReturnType<typeof statement>;

export interface SqliteD1 {
  d1: D1Database;
  /** Runs SQL directly, for a test's own checks. */
  query: (sql: string, ...params: Params) => Record<string, SQLInputValue>[];
}

export function sqliteD1(): SqliteD1 {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort())
    for (const part of readFileSync(join(MIGRATIONS, file), "utf8").split(
      "--> statement-breakpoint",
    ))
      if (part.trim() !== "") db.exec(part);
  const d1 = {
    prepare: (sql: string) => statement(db, sql, []),
    batch(statements: Statement[]) {
      db.exec("BEGIN");
      try {
        const results = statements.map((each) => ({
          results: each.rows(),
          success: true,
          meta: {},
        }));
        db.exec("COMMIT");
        return Promise.resolve(results);
      } catch (error) {
        db.exec("ROLLBACK");
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
  };
  return {
    d1,
    query: (sql, ...params) => db.prepare(sql).all(...params),
  };
}
