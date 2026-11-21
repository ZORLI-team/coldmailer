/** Applies the committed migrations (packages/db/migrations) to the local D1 of the Workers tests. */
import { applyD1Migrations } from "cloudflare:test";

const SQL = import.meta.glob<string>("../../../../../packages/db/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const MIGRATIONS = Object.entries(SQL)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([path, text]) => ({
    name: path.split("/").pop() ?? path,
    queries: text
      .split("--> statement-breakpoint")
      .map((query) => query.trim())
      .filter((query) => query.length > 0),
  }));

export async function migrate(db: D1Database): Promise<void> {
  await applyD1Migrations(db, MIGRATIONS);
}
