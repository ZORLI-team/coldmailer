// @ts-check
/**
 * A fake D1 database for packages/config/test/restore-drill.test.js (T-067):
 * a real SQLite database (node:sqlite) with every migration applied, whose
 * Time Travel keeps copies of it, behind the fake Cloudflare account of
 * fake-cloudflare.js. Nothing reaches Cloudflare.
 */
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ACCOUNT, fakeCloudflare } from "./fake-cloudflare.js";
import { at } from "./helpers.js";

const DATABASE_ID = "d1000000-0000-0000-0000-000000000001";
const MIGRATIONS = at("packages/db/migrations");

/** @type {string[]} */
const scratch = [];

/** Removes the files of every fake database made so far. */
export function removeFakeDatabases() {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** A D1 database with every migration, and a Time Travel that keeps copies of it. */
export function fakeD1() {
  const dir = mkdtempSync(join(tmpdir(), "restore-drill-"));
  scratch.push(dir);
  let db = new DatabaseSync(join(dir, "live.db"));
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    for (const statement of readFileSync(join(MIGRATIONS, file), "utf8").split(
      "--> statement-breakpoint",
    ))
      if (statement.trim() !== "") db.exec(statement);
  let saved = 0;
  /** @type {Map<string, string>} */
  const bookmarks = new Map();
  const mark = () => {
    saved += 1;
    const bookmark = `0000${String(saved).padStart(4, "0")}-bookmark`;
    const path = join(dir, `${saved}.db`);
    db.exec(`VACUUM INTO '${path}'`);
    bookmarks.set(bookmark, path);
    return bookmark;
  };
  return {
    get db() {
      return db;
    },
    restores: /** @type {string[]} */ ([]),
    mark,
    /** @param {string} bookmark */
    restore(bookmark) {
      const path = bookmarks.get(bookmark);
      if (path === undefined) throw new Error(`no bookmark ${bookmark}`);
      const previous = mark();
      db.close();
      copyFileSync(path, join(dir, "live.db"));
      db = new DatabaseSync(join(dir, "live.db"));
      this.restores.push(bookmark);
      return { bookmark, previous_bookmark: previous };
    },
  };
}

/**
 * The fake account of setup-cloudflare's tests, plus one D1 database with
 * its query and Time Travel endpoints.
 * @param {ReturnType<typeof fakeD1>} d1
 */
export function fakeAccount(d1) {
  const cloudflare = fakeCloudflare();
  cloudflare.state.d1.push({ uuid: DATABASE_ID, name: "coldmailer" });
  const base = `/client/v4/accounts/${ACCOUNT}/d1/database/${DATABASE_ID}`;
  /** @param {unknown} result */
  const ok = (result) => new Response(JSON.stringify({ success: true, errors: [], result }));
  /** @type {import("../../../scripts/setup-cloudflare/cloudflare.mjs").Fetch} */
  const fetch = async (input, init) => {
    const url = new URL(input);
    if (!url.pathname.startsWith(base)) return cloudflare.fetch(input, init);
    cloudflare.calls.push({ method: init?.method ?? "GET", path: url.pathname, body: init?.body });
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    try {
      if (url.pathname === `${base}/query`) {
        const results = d1.db.prepare(body.sql).all(...(body.params ?? []));
        return ok([{ results, success: true, meta: {} }]);
      }
      if (url.pathname === `${base}/time_travel/bookmark`) return ok({ bookmark: d1.mark() });
      if (url.pathname === `${base}/time_travel/restore`)
        return ok(d1.restore(url.searchParams.get("bookmark") ?? ""));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return new Response(
        JSON.stringify({ success: false, errors: [{ code: 7500, message }], result: null }),
        { status: 400 },
      );
    }
    return new Response(JSON.stringify({ success: false, errors: [] }), { status: 404 });
  };
  return { fetch, calls: cloudflare.calls };
}

/**
 * Inserts a row, filling every other NOT NULL column with a stand-in.
 * @param {DatabaseSync} db
 * @param {string} table
 * @param {Record<string, string | number | null>} values
 */
export function seed(db, table, values) {
  const columns = /** @type {{ name: string, notnull: number, pk: number, type: string }[]} */ (
    /** @type {unknown} */ (db.prepare(`PRAGMA table_info(${table})`).all())
  );
  /** @type {Record<string, string | number | null>} */
  const row = { ...values };
  for (const column of columns)
    if (
      !(column.name in row) &&
      column.notnull === 1 &&
      !(column.pk === 1 && column.type === "INTEGER")
    )
      row[column.name] = /int/i.test(column.type) ? 1 : `${column.name}-${Math.random()}`;
  const names = Object.keys(row);
  db.prepare(
    `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
  ).run(...names.map((name) => row[name] ?? null));
}

/** @param {DatabaseSync} db @param {string} messageId @param {string} subject */
export const indexMessage = (db, messageId, subject) =>
  seed(db, "inbox_search_documents", {
    workspace_id: "ws_1",
    message_id: messageId,
    thread_id: "th_1",
    mailbox_id: "mb_1",
    subject,
    sender: "sender-hash",
    recipients: "recipient-hash",
    body: "quarterly pipeline review",
  });
