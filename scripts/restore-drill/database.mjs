// @ts-check
/**
 * The database side of scripts/restore-drill.mjs (T-067, F-053): D1 through
 * Cloudflare's API (queries and Time Travel), row counts of every table, and
 * the health and rebuild of the inbox search index (FTS5, AC-F053-1).
 */

/** The FTS5 index of the inbox and the table it indexes (migration 0011, AC-F028-3). */
export const SEARCH_INDEX = "inbox_search";
export const SEARCH_DOCUMENTS = "inbox_search_documents";
/** The migration that creates the index and its triggers; rebuild-search reads them from it. */
export const SEARCH_MIGRATION = "packages/db/migrations/0011_inbox.sql";
/** Search documents re-indexed per statement, so each stays well inside D1's time limit. */
const REINDEX_ROWS = 5000;
/** FTS5's own tables beside a virtual table. */
const SHADOW = /^(.+)_(data|idx|docsize|config|content)$/;

/**
 * @typedef {Record<string, unknown>} Row
 * @typedef {{ sql: (text: string, params?: unknown[]) => Promise<Row[]>,
 *   bookmark: () => Promise<string>,
 *   restore: (bookmark: string) => Promise<{ bookmark: string, previous: string }> }} Database
 * @typedef {{ present: boolean, intact: boolean, problem: string | null,
 *   documents: number, indexed: number }} SearchHealth
 * @typedef {{ tables: Map<string, number>, search: SearchHealth }} Snapshot
 */

/**
 * The few D1 calls the commands make, through Cloudflare's API.
 * @param {ReturnType<typeof import("../setup-cloudflare/cloudflare.mjs").cloudflareApi>} api
 * @param {string} account
 * @param {string} id the database's uuid
 * @returns {Database}
 */
export function d1Database(api, account, id) {
  const base = `/accounts/${account}/d1/database/${id}`;
  return {
    sql: async (text, params = []) => {
      const result = await api.post(`${base}/query`, { sql: text, params });
      const last = Array.isArray(result) ? result.at(-1) : undefined;
      return Array.isArray(last?.results) ? last.results : [];
    },
    bookmark: async () => String((await api.get(`${base}/time_travel/bookmark`)).bookmark),
    restore: async (bookmark) => {
      const result = await api.post(
        `${base}/time_travel/restore?bookmark=${encodeURIComponent(bookmark)}`,
        {},
      );
      return { bookmark: String(result.bookmark), previous: String(result.previous_bookmark) };
    },
  };
}

/** @param {unknown} value */
export const count = (value) => Number(value ?? 0);

/** @param {string} name a table name read from sqlite_master */
const quoted = (name) => `"${name.replaceAll('"', '""')}"`;

/**
 * The application's tables (not SQLite's, Cloudflare's or FTS5's own).
 * @param {Database} db
 * @returns {Promise<string[]>}
 */
async function tablesOf(db) {
  const rows = await db.sql(
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name <> 'd1_migrations' ORDER BY name",
  );
  const virtual = new Set(
    rows
      .filter((row) => /^CREATE VIRTUAL TABLE/i.test(String(row["sql"])))
      .map((row) => String(row["name"])),
  );
  return rows
    .map((row) => String(row["name"]))
    .filter((name) => !virtual.has(name) && !virtual.has(SHADOW.exec(name)?.[1] ?? ""));
}

/**
 * How the inbox search index stands: there, internally whole (FTS5's own
 * integrity check), and holding one entry per search document.
 * @param {Database} db
 * @returns {Promise<SearchHealth>}
 */
export async function searchHealth(db) {
  const [documents] = await db.sql(`SELECT COUNT(*) AS n FROM ${SEARCH_DOCUMENTS}`);
  const present =
    (await db.sql("SELECT name FROM sqlite_master WHERE name = ?", [SEARCH_INDEX])).length > 0;
  const health = {
    present,
    intact: false,
    problem: /** @type {string | null} */ (null),
    documents: count(documents?.["n"]),
    indexed: 0,
  };
  if (!present) return { ...health, problem: `the ${SEARCH_INDEX} index is missing` };
  try {
    await db.sql(`INSERT INTO ${SEARCH_INDEX}(${SEARCH_INDEX}) VALUES ('integrity-check')`);
    const [indexed] = await db.sql(`SELECT COUNT(*) AS n FROM ${SEARCH_INDEX}_docsize`);
    health.indexed = count(indexed?.["n"]);
  } catch (error) {
    return { ...health, problem: error instanceof Error ? error.message : String(error) };
  }
  if (health.indexed !== health.documents)
    return {
      ...health,
      problem: `${health.indexed} index entries for ${health.documents} search documents`,
    };
  return { ...health, intact: true };
}

/**
 * Row counts of every table and the search index's health.
 * @param {Database} db
 * @returns {Promise<Snapshot>}
 */
export async function snapshot(db) {
  const names = await tablesOf(db);
  /** @type {Map<string, number>} */
  const tables = new Map();
  if (names.length > 0) {
    const rows = await db.sql(
      names
        .map(
          (name) =>
            `SELECT '${name.replaceAll("'", "''")}' AS t, COUNT(*) AS n FROM ${quoted(name)}`,
        )
        .join(" UNION ALL "),
    );
    for (const row of rows) tables.set(String(row["t"]), count(row["n"]));
  }
  return { tables, search: await searchHealth(db) };
}

/** @param {SearchHealth} search */
export const describeSearch = (search) =>
  search.intact
    ? `whole: ${search.indexed} entries for ${search.documents} messages`
    : `NOT whole: ${search.problem ?? "unknown"}`;

/**
 * The tables whose counts differ between two snapshots.
 * @param {Snapshot} before
 * @param {Snapshot} after
 */
export function differences(before, after) {
  const names = new Set([...before.tables.keys(), ...after.tables.keys()]);
  return [...names]
    .filter((name) => before.tables.get(name) !== after.tables.get(name))
    .map(
      (name) =>
        `${name}: ${before.tables.get(name) ?? "none"} -> ${after.tables.get(name) ?? "none"}`,
    );
}

/**
 * The statements that make the search index and its triggers again, read from
 * the migration that first made them (so they never drift from it).
 * @param {string} migrationText
 */
export function searchSchema(migrationText) {
  const statements = migrationText
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(
      (part) =>
        part.startsWith(`CREATE VIRTUAL TABLE \`${SEARCH_INDEX}\``) ||
        (part.startsWith("CREATE TRIGGER") && part.includes(`ON \`${SEARCH_DOCUMENTS}\``)),
    );
  if (!statements.some((part) => part.startsWith("CREATE VIRTUAL TABLE")))
    throw new Error(`${SEARCH_MIGRATION} no longer creates ${SEARCH_INDEX}`);
  return statements;
}

/**
 * Rebuilds the search index: drops it and its triggers (a damaged index
 * cannot be trusted to empty itself), makes them again as the migration did,
 * and indexes every search document again.
 * @param {Database} db
 * @param {string[]} schema from searchSchema()
 */
export async function rebuildSearch(db, schema) {
  for (const name of schema.map((part) => /^CREATE TRIGGER `([^`]+)`/.exec(part)?.[1]))
    if (name !== undefined) await db.sql(`DROP TRIGGER IF EXISTS \`${name}\``);
  await db.sql(`DROP TABLE IF EXISTS ${SEARCH_INDEX}`);
  for (const statement of schema) await db.sql(statement);
  const [last] = await db.sql(`SELECT COALESCE(MAX(seq), 0) AS n FROM ${SEARCH_DOCUMENTS}`);
  for (let from = 0; from < count(last?.["n"]); from += REINDEX_ROWS)
    await db.sql(
      `INSERT INTO ${SEARCH_INDEX}(rowid, subject, sender, recipients, body) SELECT seq, subject, sender, recipients, body FROM ${SEARCH_DOCUMENTS} WHERE seq > ? AND seq <= ?`,
      [from, from + REINDEX_ROWS],
    );
}
