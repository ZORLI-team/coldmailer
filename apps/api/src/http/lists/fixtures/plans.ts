// How SQLite answers a read, for the tests that check which index does.
import { env } from "cloudflare:workers";

/** What SQLite does for one read. */
export async function stepsOf(query: {
  toSQL(): { sql: string; params: unknown[] };
}): Promise<string[]> {
  const { sql, params } = query.toSQL();
  const { results } = await env.DB.prepare(`explain query plan ${sql}`)
    .bind(...params)
    .all<{ detail: string }>();
  return results.map(({ detail }) => detail);
}

/** The steps that read all of the workspace's rows of a table, or all of one status. */
export const wide = (lines: readonly string[], table: string) =>
  lines.filter((line) =>
    new RegExp(
      `^(SCAN|SEARCH) ${table}\\b(?!.*workspace_id=\\? AND (?!status=)|.*\\((id|rowid)=)`,
    ).test(line),
  );
