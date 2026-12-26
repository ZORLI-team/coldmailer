/**
 * `db.forWorkspace(id)` (AC-F004-1): query helpers that add the workspace
 * filter to every read, update and delete they build, and set the workspace
 * and timestamps on every insert.
 */
import { D1_BOUND_PARAMETERS_MAX } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, eq, isNull, sql, type InferInsertModel, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { rowsFrom } from "./insert-from.ts";
import type { QueryRegistry, ScopedQuery } from "./query.ts";
import {
  columnsNamed,
  paged,
  SCOPE_FIELDS,
  type AggregateValue,
  type InsertOptions,
  type InsertRow,
  type NewRow,
  type Row,
  type RowChanges,
  type ScopedTable,
  type SelectOptions,
} from "./rows.ts";
import { UnitOfWork, type UnitOfWorkOptions } from "./unit-of-work.ts";

export interface RepositoryContext {
  db: DrizzleD1Database;
  registry: QueryRegistry;
  now: () => number;
  commit: (queries: readonly ScopedQuery<unknown>[]) => Promise<unknown[]>;
  unitOfWork: Omit<UnitOfWorkOptions, "commit">;
}

function withoutScopeFields(values: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !SCOPE_FIELDS.includes(key)));
}

export class ScopedRepository {
  /** The workspace every query is limited to; null for instance-wide rows. */
  readonly workspaceId: Id<"ws"> | null;
  readonly #context: RepositoryContext;

  constructor(workspaceId: Id<"ws"> | null, context: RepositoryContext) {
    this.workspaceId = workspaceId;
    this.#context = context;
  }

  /** The filter this repository adds to every query on `table`. */
  scopeFilter(table: ScopedTable): SQL {
    return this.workspaceId === null
      ? isNull(table.workspaceId)
      : eq(table.workspaceId, this.workspaceId);
  }

  #filter(table: ScopedTable, where: SQL | undefined): SQL {
    const scope = this.scopeFilter(table);
    return where === undefined ? scope : (and(scope, where) ?? scope);
  }

  select<T extends ScopedTable>(table: T, options: SelectOptions = {}): ScopedQuery<Row<T>[]> {
    const { db, registry } = this.#context;
    const query = db.select().from(table).where(this.#filter(table, options.where)).$dynamic();
    return registry.track(paged(query, options));
  }

  /** `select` with only these columns of each row, for a caller that needs no more. */
  pick<T extends ScopedTable, Name extends keyof Row<T>>(
    table: T,
    columns: readonly Name[],
    options: SelectOptions = {},
  ): ScopedQuery<Pick<Row<T>, Name>[]> {
    const { db, registry } = this.#context;
    const query = db
      .select(columnsNamed(table, columns))
      .from(table)
      .where(this.#filter(table, options.where))
      .$dynamic();
    return registry.track(paged(query, options));
  }

  /**
   * Grouped values of `table` in this scope, worked out by the database:
   * `select <fields> from table where <scope> and where group by ...`. Each
   * field is a column or an SQL expression typed with `sql<T>` (`sum`,
   * `min`), so a summary reads one row per group rather than every row.
   */
  aggregate<Fields extends Record<string, SQL | SQLiteColumn>>(
    table: ScopedTable,
    fields: Fields,
    options: Omit<SelectOptions, "offset"> & { groupBy: readonly (SQL | SQLiteColumn)[] },
  ): ScopedQuery<{ [Key in keyof Fields]: AggregateValue<Fields[Key]> }[]> {
    const { db, registry } = this.#context;
    const selected: Record<string, SQL | SQLiteColumn> = fields;
    const grouped = db
      .select(selected)
      .from(table)
      .where(this.#filter(table, options.where))
      .groupBy(...options.groupBy)
      .$dynamic();
    return registry.track(paged(grouped, options));
  }

  insert<T extends ScopedTable>(
    table: T,
    rows: InsertRow<T> | NewRow<T> | readonly NewRow<T>[],
    options: InsertOptions = {},
  ): ScopedQuery<Row<T>[]> {
    const list: readonly object[] = Array.isArray(rows) ? rows : [rows];
    if (list.length === 0)
      throw new AppError(CORE_ERRORS.invalidInput, { message: "There is nothing to insert." });
    const time = this.#context.now();
    const values = list.map((row) => ({
      ...withoutScopeFields(row),
      workspaceId: this.workspaceId,
      createdAt: time,
      updatedAt: time,
    })) as InferInsertModel<T>[];
    const { db, registry } = this.#context;
    const insert = db.insert(table).values(values);
    return registry.track(
      options.ignoreConflicts === true
        ? insert.onConflictDoNothing().returning()
        : insert.returning(),
    );
  }

  /**
   * One new row of `table` for each matching row of `source`, both in this
   * scope: `insert into table select ... from source where ...`. A value is
   * a column of `source`, an SQL expression, or fixed; a column left out is
   * null. For a line that must exist only if an update of the same batch
   * matched (the history of a task that was taken, CR-185).
   */
  insertFrom<T extends ScopedTable>(
    table: T,
    source: ScopedTable,
    values: { [Key in keyof NewRow<T>]?: NewRow<T>[Key] | SQL | SQLiteColumn },
    where: SQL | undefined,
  ): ScopedQuery<Row<T>[]> {
    const time = this.#context.now();
    const given: Record<string, unknown> = {
      ...withoutScopeFields(values),
      workspaceId: this.workspaceId,
      createdAt: time,
      updatedAt: time,
    };
    const { db, registry } = this.#context;
    return registry.track(
      db
        .insert(table)
        .select(rowsFrom(table, source, given, this.#filter(source, where)))
        .returning(),
    );
  }

  /**
   * `rows` as as many inserts as D1's limit on bound values needs: each
   * binds at most D1_BOUND_PARAMETERS_MAX values (a row binds its fields,
   * the column defaults and the scope columns, counted from its own SQL).
   * Run them in one batch to keep them atomic.
   */
  insertMany<T extends ScopedTable>(
    table: T,
    rows: readonly NewRow<T>[],
    options: InsertOptions = {},
  ): ScopedQuery<Row<T>[]>[] {
    const chunks: NewRow<T>[][] = [];
    let chunk: NewRow<T>[] = [];
    let bound = 0;
    for (const row of rows) {
      const size = this.#boundValuesOf(table, row);
      if (chunk.length > 0 && bound + size > D1_BOUND_PARAMETERS_MAX) {
        chunks.push(chunk);
        chunk = [];
        bound = 0;
      }
      chunk.push(row);
      bound += size;
    }
    if (chunk.length > 0) chunks.push(chunk);
    return chunks.map((list) => this.insert(table, list, options));
  }

  /** The values one row's insert binds, read from the SQL it builds. */
  #boundValuesOf<T extends ScopedTable>(table: T, row: NewRow<T>): number {
    const values = {
      ...withoutScopeFields(row),
      workspaceId: this.workspaceId,
      createdAt: 0,
      updatedAt: 0,
    };
    return this.#context.db
      .insert(table)
      .values([values as InferInsertModel<T>])
      .toSQL().params.length;
  }

  update<T extends ScopedTable>(
    table: T,
    changes: RowChanges<T>,
    where?: SQL,
  ): ScopedQuery<Row<T>[]> {
    const set = { ...withoutScopeFields(changes), updatedAt: this.#context.now() };
    const { db, registry } = this.#context;
    return registry.track(
      db
        .update(table)
        .set(set as Partial<InferInsertModel<T>>)
        .where(this.#filter(table, where))
        .returning(),
    );
  }

  delete<T extends ScopedTable>(table: T, where?: SQL): ScopedQuery<Row<T>[]> {
    const { db, registry } = this.#context;
    return registry.track(db.delete(table).where(this.#filter(table, where)).returning());
  }

  /**
   * Deletes at most `limit` matching rows, in the order they were written, or
   * by `orderBy` when an index answers it: for purging a large table a part at
   * a time. Answers one entry per row.
   */
  deleteSome(
    table: ScopedTable,
    limit: number,
    where?: SQL,
    orderBy: SQL | SQLiteColumn = sql`rowid`,
  ): ScopedQuery<{ createdAt: unknown }[]> {
    const { db, registry } = this.#context;
    const some = db
      .select({ row: sql`rowid` })
      .from(table)
      .where(this.#filter(table, where))
      .orderBy(orderBy)
      .limit(limit);
    return registry.track(
      db
        .delete(table)
        .where(sql`rowid in (${some})`)
        .returning({ createdAt: table.createdAt }),
    );
  }

  /**
   * The first value of `column` in the rows of `table` that match, as an SQL
   * expression for an update or a filter of the same batch: `(select column
   * from table where <workspace> and where order by ... limit 1)`.
   */
  first(
    table: ScopedTable,
    column: SQLiteColumn,
    options: Pick<SelectOptions, "where" | "orderBy"> = {},
  ): SQL {
    let query = this.#context.db
      .select({ value: column })
      .from(table)
      .where(this.#filter(table, options.where))
      .$dynamic();
    if (options.orderBy !== undefined) query = query.orderBy(...options.orderBy);
    return sql`(${query.limit(1)})`;
  }

  /** Every value of `column` in the matching rows, as a subquery for `inArray`. */
  values(table: ScopedTable, column: SQLiteColumn, where?: SQL): SQL {
    const query = this.#context.db
      .select({ value: column })
      .from(table)
      .where(this.#filter(table, where));
    return sql`(${query})`;
  }

  /** How many rows match, as an SQL expression: `(select count(*) from ...)`. */
  count(table: ScopedTable, where?: SQL): SQL<number> {
    return sql<number>`(select count(*) from ${table} where ${this.#filter(table, where)})`;
  }

  /** Whether any row matches, as an SQL condition: `exists (select 1 from ...)`. */
  exists(table: ScopedTable, where?: SQL): SQL {
    return sql`exists (select 1 from ${table} where ${this.#filter(table, where)})`;
  }

  /** The matching rows' values of `column` as a JSON array (text), as an SQL expression. */
  jsonArray(table: ScopedTable, column: SQLiteColumn, where?: SQL): SQL<string> {
    return sql<string>`(select json_group_array(${column}) from ${table} where ${this.#filter(table, where)})`;
  }

  /** Collects state changes and their outbox events for one atomic batch. */
  unitOfWork(): UnitOfWork {
    return new UnitOfWork(this, { ...this.#context.unitOfWork, commit: this.#context.commit });
  }
}
