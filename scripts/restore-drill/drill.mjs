// @ts-check
/**
 * The timed restore drill of scripts/restore-drill.mjs (T-067, AC-F053-3):
 * note a bookmark, change the database, restore it with Time Travel, check
 * the change is gone and the search index whole, and time every step.
 */
import { join } from "node:path";
import {
  describeSearch,
  differences,
  rebuildSearch,
  SEARCH_MIGRATION,
  searchHealth,
  searchSchema,
  snapshot,
} from "./database.mjs";

/** The table the drill makes after its bookmark, which the restore must take away. */
export const DRILL_MARKER = "restore_drill_marker";

/**
 * @typedef {import("./database.mjs").Database} Database
 * @typedef {{
 *   argv: string[],
 *   env: Record<string, string | undefined>,
 *   root: string,
 *   fetch: import("../setup-cloudflare/cloudflare.mjs").Fetch,
 *   readFile: (path: string) => string,
 *   write: (path: string, text: string) => void,
 *   say: (line: string) => void,
 *   now: () => number,
 * }} Io
 */

/**
 * The timed drill (AC-F053-3).
 * @param {Database} db
 * @param {Io} io
 * @param {string} name
 * @returns {Promise<number>}
 */
export async function drill(db, io, name) {
  const started = io.now();
  let last = started;
  /** @type {[string, number][]} */
  const times = [];
  const step = (/** @type {string} */ label) => {
    const at = io.now();
    times.push([label, at - last]);
    last = at;
  };
  const before = await snapshot(db);
  if (before.tables.has(DRILL_MARKER)) {
    io.say(
      `${DRILL_MARKER} already exists: an earlier drill did not finish. Restore or drop it first.`,
    );
    return 1;
  }
  io.say(`Before: ${before.tables.size} tables; search index ${describeSearch(before.search)}.`);
  step("read the database");
  const bookmark = await db.bookmark();
  io.say(`Restore point (bookmark): ${bookmark}`);
  step("note the restore point");
  await db.sql(`CREATE TABLE ${DRILL_MARKER} (made_at INTEGER NOT NULL)`);
  await db.sql(`INSERT INTO ${DRILL_MARKER} (made_at) VALUES (?)`, [io.now()]);
  io.say(`Changed the database after the restore point: made ${DRILL_MARKER}.`);
  step("change the database");
  const restored = await db.restore(bookmark);
  io.say(`Restored ${name} to ${restored.bookmark}. To undo: --bookmark=${restored.previous}`);
  step("restore with Time Travel");
  const after = await snapshot(db);
  step("check the restored database");
  /** @type {string[]} */
  const failures = [];
  if (after.tables.has(DRILL_MARKER)) failures.push(`${DRILL_MARKER} is still there`);
  if (!after.search.intact) {
    io.say(`Search index ${describeSearch(after.search)}; rebuilding it.`);
    await rebuildSearch(db, searchSchema(io.readFile(join(io.root, SEARCH_MIGRATION))));
    const rebuilt = await searchHealth(db);
    if (!rebuilt.intact) failures.push(`search index ${describeSearch(rebuilt)}`);
    step("rebuild the search index");
  }
  const changed = differences(before, after);
  io.say(
    changed.length === 0
      ? "Every table holds the same number of rows as before."
      : `Row counts that differ (writes during the drill were rolled back too):\n  ${changed.join("\n  ")}`,
  );
  io.say("Times:");
  for (const [label, ms] of times) io.say(`  ${label.padEnd(28)} ${(ms / 1000).toFixed(1)} s`);
  io.say(`  ${"total".padEnd(28)} ${((io.now() - started) / 1000).toFixed(1)} s`);
  if (failures.length > 0) {
    io.say(`Drill FAILED: ${failures.join("; ")}.`);
    return 1;
  }
  io.say(
    `Drill passed: the change is gone and the search index is ${describeSearch(after.search).split(":")[0]}.`,
  );
  return 0;
}
