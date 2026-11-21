/** A D1 stand-in for Node unit tests: records batches, answers empty results or fails. */
export interface StubD1 {
  d1: D1Database;
  batches: { sql: string; params: unknown[] }[][];
}

interface Statement {
  sql: string;
  params: unknown[];
  bind(...params: unknown[]): Statement;
}

export function stubD1(failWith?: Error): StubD1 {
  const batches: StubD1["batches"] = [];
  const prepare = (sql: string): Statement => ({
    sql,
    params: [],
    bind(...params) {
      return { ...this, params };
    },
  });
  const d1 = {
    prepare,
    batch(statements: Statement[]) {
      if (failWith) return Promise.reject(failWith);
      batches.push(statements.map(({ sql, params }) => ({ sql, params })));
      return Promise.resolve(statements.map(() => ({ results: [], success: true, meta: {} })));
    },
  };
  return { d1: d1 as unknown as D1Database, batches };
}
