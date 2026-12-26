/**
 * @ce/db's types name Workers' global `D1Database`. This package runs on
 * Node with Node's types, so it declares only that name and what @ce/db
 * calls on it, instead of loading every Workers global (which would replace
 * Node's own `Response`, `process` and the rest for the whole package).
 */
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all(): Promise<{ results: Record<string, unknown>[] }>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}
