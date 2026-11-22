/**
 * Queries built by a scoped repository. They are the only thing `db.batch()`
 * and a unit of work accept: the type has no `where`, so the workspace filter
 * cannot be replaced, and `batch()` refuses any object it did not build.
 */
import { AppError } from "@ce/core/errors";
import { DB_ERRORS } from "./errors.ts";

declare const scopedBrand: unique symbol;

export interface ScopedQuery<Result> extends PromiseLike<Result> {
  readonly [scopedBrand]: true;
  /** The SQL and parameters, for tests and EXPLAIN QUERY PLAN. */
  toSQL(): { sql: string; params: unknown[] };
}

/** The result type of a scoped query. */
export type ResultOf<Query> = Query extends ScopedQuery<infer Result> ? Result : never;

/** Remembers which query objects a repository built. */
export class QueryRegistry {
  readonly #built = new WeakSet<object>();

  track<Result>(query: object): ScopedQuery<Result> {
    this.#built.add(query);
    return query as ScopedQuery<Result>;
  }

  assertScoped(query: unknown): void {
    if (typeof query !== "object" || query === null || !this.#built.has(query))
      throw new AppError(DB_ERRORS.unscopedQuery);
  }
}
