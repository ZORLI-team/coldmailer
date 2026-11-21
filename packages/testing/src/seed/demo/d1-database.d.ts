/**
 * @ce/db's types name Workers' global `D1Database`. This package runs on
 * Node with Node's types, so it declares only that name, the part the demo
 * seed uses, instead of loading every Workers global (which would replace
 * Node's own `Response`, `process` and the rest for the whole package).
 */
interface D1Database {
  prepare(query: string): unknown;
  batch(statements: unknown[]): Promise<unknown[]>;
}
