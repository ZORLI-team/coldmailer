/**
 * `createDatabase(env.DB)`: the only way the rest of the code reaches D1.
 * It hands out scoped repositories and runs their queries in batches; the
 * Drizzle client itself never leaves this package (AC-F004-2).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { parseId, type Id } from "@ce/core/ids";
import type { BatchItem } from "drizzle-orm/batch";
import { drizzle } from "drizzle-orm/d1";
import { DB_ERRORS } from "./errors.ts";
import { refreshPlaces, staleWorkspaces, type RefreshLimits } from "./place-refresh.ts";
import { QueryRegistry, type ResultOf, type ScopedQuery } from "./query.ts";
import { ScopedRepository, type RepositoryContext } from "./scoped-repository.ts";
import type { UnitOfWorkOptions } from "./unit-of-work.ts";

export interface DatabaseOptions {
  /** The clock for created_at and updated_at; Date.now by default. */
  now?: () => number;
  /** The event catalog check that `uow.emit()` runs before accepting an event. */
  validateEvent?: UnitOfWorkOptions["validateEvent"];
}

export type BatchResults<Queries extends readonly ScopedQuery<unknown>[]> = {
  -readonly [Index in keyof Queries]: ResultOf<Queries[Index]>;
};

export interface Database {
  /** Query helpers limited to one workspace. */
  forWorkspace(workspaceId: string): ScopedRepository;
  /** Query helpers limited to instance-wide rows (workspace_id is null). */
  forInstance(): ScopedRepository;
  /** Runs scoped queries as one D1 batch: one transaction, all or nothing. */
  batch<const Queries extends readonly ScopedQuery<unknown>[]>(
    queries: Queries,
  ): Promise<BatchResults<Queries>>;
  /** Works out again the stored places that may have changed (CR-230); answers whether all are done. */
  refreshPlaces(workspaceId: string, limits: RefreshLimits): Promise<boolean>;
  /** At most `limit` workspaces with places to work out again. */
  staleWorkspaces(limit: number): Promise<string[]>;
  /**
   * Counts again the tables that have grown or shrunk a lot (`PRAGMA optimize`,
   * CR-230): by those statistics SQLite chooses which index answers a query.
   */
  refreshStatistics(): Promise<void>;
}

const CONSTRAINT = /constraint failed/i;

/** Messages of an error and its causes: Drizzle wraps the D1 error. */
function messages(error: unknown): string[] {
  const seen = new Set<Error>();
  for (let current = error; current instanceof Error && !seen.has(current); current = current.cause)
    seen.add(current);
  return [...seen].map((each) => each.message);
}

function writeError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const conflict = messages(error).some((message) => CONSTRAINT.test(message));
  return new AppError(conflict ? CORE_ERRORS.conflict : DB_ERRORS.writeFailed, { cause: error });
}

export function createDatabase(d1: D1Database, options: DatabaseOptions = {}): Database {
  const db = drizzle(d1);
  const registry = new QueryRegistry();

  async function batch(queries: readonly ScopedQuery<unknown>[]): Promise<unknown[]> {
    for (const query of queries) registry.assertScoped(query);
    const [first, ...rest] = queries as unknown as readonly BatchItem<"sqlite">[];
    if (first === undefined) return [];
    try {
      return await db.batch([first, ...rest]);
    } catch (error) {
      throw writeError(error);
    }
  }

  const context: RepositoryContext = {
    db,
    registry,
    now: options.now ?? Date.now,
    commit: batch,
    unitOfWork: { validateEvent: options.validateEvent },
  };
  const scoped = (workspaceId: Id<"ws"> | null) => new ScopedRepository(workspaceId, context);

  return Object.freeze({
    forWorkspace: (workspaceId: string) => scoped(parseId(workspaceId, "ws")),
    forInstance: () => scoped(null),
    batch: batch as Database["batch"],
    refreshPlaces: (workspaceId: string, limits: RefreshLimits) =>
      refreshPlaces(d1, parseId(workspaceId, "ws"), context.now(), limits),
    staleWorkspaces: (limit: number) => staleWorkspaces(d1, limit),
    refreshStatistics: async () => {
      await d1.prepare("PRAGMA optimize").run();
    },
  });
}
