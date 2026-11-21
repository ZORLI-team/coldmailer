#!/usr/bin/env node
// @ts-check
/**
 * `node scripts/restore-drill.mjs` (T-067, F-053): the tools of the restore
 * guide, docs/operations/restore.md. It talks to Cloudflare's API with the
 * person's own CLOUDFLARE_API_TOKEN (never printed or written), the same way
 * scripts/setup-cloudflare.mjs does.
 *
 * - `check`: reads the database's current bookmark, row counts and the
 *   health of the inbox search index (FTS5). Changes nothing.
 * - `drill`: a timed restore drill on a database you name twice: notes the
 *   current bookmark, makes a change, restores D1 to the bookmark with Time
 *   Travel, checks the change is gone and the search index is whole, and
 *   prints how long each step took (AC-F053-3).
 * - `keep`: before a real restore, writes what must outlive it to a file:
 *   suppressions and person deletions made since the restore point (CR-094).
 *   Hashes and ids only, never an address.
 * - `reapply`: after the restore, puts those suppressions back and lists the
 *   deletions to make again.
 * - `rebuild-search`: rebuilds the inbox search index when `check` finds it
 *   missing or damaged (AC-F053-1).
 *
 * Every function takes its outside world (the API, files, clock, output) as
 * an argument, so packages/config/test/restore-drill.test.js runs it against
 * a fake account; nothing in the tests reaches Cloudflare.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  d1Database,
  describeSearch,
  rebuildSearch,
  SEARCH_MIGRATION,
  searchHealth,
  searchSchema,
  snapshot,
} from "./restore-drill/database.mjs";
import { drill } from "./restore-drill/drill.mjs";
import { keep, parseTime, reapply } from "./restore-drill/keep.mjs";
import { cloudflareApi, KINDS, resolveAccount } from "./setup-cloudflare/cloudflare.mjs";

export { DRILL_MARKER } from "./restore-drill/drill.mjs";

export const DEFAULT_DATABASE = "coldmailer";

export const USAGE = `Usage: node scripts/restore-drill.mjs <command> [--database <name>] [--account-id <id>] [options]

Commands (docs/operations/restore.md explains when to use each):
  check                         read the bookmark, row counts and the search index's health
  drill --overwrite <name>      timed drill: bookmark, change, Time Travel restore, verify
                                (overwrites the database: never run it on one in use)
  keep --since <time> --out <file>
                                before a restore: save suppressions and person deletions
                                made since <time> (ISO date-time or Unix seconds)
  reapply --file <file>         after a restore: put those suppressions back and list the
                                deletions to make again
  rebuild-search [--force]      rebuild the inbox search index when check finds it
                                missing or damaged

  --database    the D1 database's name (default ${DEFAULT_DATABASE}, or your --prefix)
  --account-id  the account, when the token sees more than one
Needs CLOUDFLARE_API_TOKEN in your shell with D1: Edit (docs/self-hosting/README.md).
`;

/** @param {string[]} argv */
function options(argv) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      database: { type: "string", default: DEFAULT_DATABASE },
      "account-id": { type: "string" },
      overwrite: { type: "string" },
      since: { type: "string" },
      out: { type: "string" },
      file: { type: "string" },
      force: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  });
}

/**
 * @param {import("./restore-drill/drill.mjs").Io} io
 * @returns {Promise<number>} the exit code
 */
export async function restoreDrill(io) {
  /** @type {ReturnType<typeof options>} */
  let parsed;
  try {
    parsed = options(io.argv);
  } catch (error) {
    io.say(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const command = positionals[0];
  if (values.help || command === undefined) {
    io.say(USAGE);
    return values.help ? 0 : 2;
  }
  const commands = ["check", "drill", "keep", "reapply", "rebuild-search"];
  if (!commands.includes(command) || positionals.length > 1) {
    io.say(`Unknown command "${positionals.join(" ")}".\n\n${USAGE}`);
    return 2;
  }
  const name = values.database ?? DEFAULT_DATABASE;
  if (command === "drill" && values.overwrite !== name) {
    io.say(
      `The drill overwrites the database ${name} with Time Travel. Run it only on a database that is not in use (docs/operations/restore.md), and confirm with --overwrite ${name}.`,
    );
    return 2;
  }
  const since = values.since === undefined ? null : parseTime(values.since);
  if (command === "keep" && (since === null || values.out === undefined)) {
    io.say("keep needs --since <ISO date-time or Unix seconds> and --out <file>.");
    return 2;
  }
  if (command === "reapply" && values.file === undefined) {
    io.say("reapply needs --file <the file keep wrote>.");
    return 2;
  }
  const token = io.env["CLOUDFLARE_API_TOKEN"];
  if (!token) {
    io.say(
      "Set CLOUDFLARE_API_TOKEN in your shell first (docs/self-hosting/README.md says how; it needs D1: Edit).",
    );
    return 2;
  }
  const api = cloudflareApi({ token, fetch: io.fetch });
  const account = await resolveAccount(
    api,
    values["account-id"] ?? io.env["CLOUDFLARE_ACCOUNT_ID"],
  );
  const id = await KINDS.d1.find(api, account, name);
  if (id === null) {
    io.say(`No D1 database named ${name} in account ${account}. Pass --database <name>.`);
    return 2;
  }
  const db = d1Database(api, account, id);
  io.say(`D1 database ${name} (${id}) in account ${account}.`);

  if (command === "check") {
    const now = await snapshot(db);
    io.say(`Current bookmark: ${await db.bookmark()}`);
    io.say(
      `Tables: ${now.tables.size}, rows: ${[...now.tables.values()].reduce((a, b) => a + b, 0)}.`,
    );
    io.say(`Search index ${describeSearch(now.search)}.`);
    return now.search.intact ? 0 : 1;
  }
  if (command === "drill") return drill(db, io, name);
  if (command === "keep")
    return keep(db, io, { database: name, since: since ?? 0, out: values.out ?? "" });
  if (command === "reapply") return reapply(db, io, values.file ?? "");
  const health = await searchHealth(db);
  if (health.intact && !values.force) {
    io.say(
      `Search index ${describeSearch(health)}. Nothing to rebuild (a rebuild drops message bodies from search; --force rebuilds anyway).`,
    );
    return 0;
  }
  io.say(`Search index ${describeSearch(health)}; rebuilding it.`);
  await rebuildSearch(db, searchSchema(io.readFile(join(io.root, SEARCH_MIGRATION))));
  const rebuilt = await searchHealth(db);
  io.say(`Search index ${describeSearch(rebuilt)}.`);
  return rebuilt.intact ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await restoreDrill({
      argv: process.argv.slice(2),
      env: process.env,
      root: fileURLToPath(new URL("..", import.meta.url)),
      fetch: (input, init) => fetch(input, init),
      readFile: (path) => readFileSync(path, "utf8"),
      write: (path, text) => writeFileSync(path, text),
      say: (line) => process.stdout.write(`${line}\n`),
      now: () => Date.now(),
    });
  } catch (error) {
    process.stderr.write(
      `restore-drill: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
