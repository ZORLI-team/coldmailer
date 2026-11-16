// @ts-check
/**
 * `pnpm seed:demo` (T-071): puts the running example into the local D1
 * database that `pnpm dev` uses, through the scoped repository in @ce/db.
 * It only ever opens the API's `dev` environment with local bindings
 * (`remoteBindings: false`; that environment's database has a placeholder
 * id), applies pending migrations locally first, and refuses `--remote` and
 * every other flag that could name another database. `--persist-to <dir>`
 * picks another local state folder, as Wrangler's flag of the same name.
 * Node 22 runs @ce/testing's TypeScript directly.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase } from "@ce/db";
import { parseSeedArgs, seedDemoDatabase, seedDemoRawMessages } from "@ce/testing/seed/demo";
import { getPlatformProxy } from "wrangler";

const API_DIR = fileURLToPath(new URL("../apps/api", import.meta.url));
const CONFIG = join(API_DIR, "wrangler.jsonc");
const ENVIRONMENT = "dev";

/** @param {string} line */
function say(line) {
  process.stdout.write(`${line}\n`);
}

/** @param {unknown} error */
function fail(error) {
  process.stderr.write(`seed:demo: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}

/** @type {import("@ce/testing/seed/demo").SeedDemoArgs} */
let args = {};
try {
  args = parseSeedArgs(process.argv.slice(2));
} catch (error) {
  fail(error);
}
const persist = args.persistTo === undefined ? [] : ["--persist-to", args.persistTo];

const migrate = spawnSync(
  "pnpm",
  [
    "exec",
    "wrangler",
    "d1",
    "migrations",
    "apply",
    "DB",
    "--local",
    "--env",
    ENVIRONMENT,
    ...persist,
  ],
  { cwd: API_DIR, stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, CI: "1" } },
);
if (migrate.status !== 0) fail(new Error("applying the local migrations failed (see above)."));

const proxy = await getPlatformProxy({
  configPath: CONFIG,
  environment: ENVIRONMENT,
  remoteBindings: false,
  // Wrangler's commands keep local state in the config's folder; name it, so this matches.
  persist: { path: join(args.persistTo ?? join(API_DIR, ".wrangler/state"), "v3") },
});
try {
  const { DB, BLOBS } = /** @type {{ DB: D1Database, BLOBS: R2Bucket }} */ (proxy.env);
  const result = await seedDemoDatabase(createDatabase(DB));
  // The messages' raw copies, which the rows just written name (T-037).
  const raw = await seedDemoRawMessages(BLOBS, result);
  const { data } = result;
  say(
    `Demo workspace ${result.workspaceId} (BuildBase ${result.buildBaseWorkspaceId}) ${
      result.provisioned ? "provisioned" : "was already provisioned"
    }; sign in as ${data.sender.email} under \`pnpm dev\`.`,
  );
  for (const { writer, rows } of result.written) say(`  ${writer}: ${rows} rows`);
  say(`  raw messages: ${raw} copies in the local R2 bucket`);
  say(
    `  example: ${data.offer.name} offer, "${data.persona.name}" persona, ${data.companies.length} companies, ${data.contacts.length} contacts, ${data.threads.length} threads`,
  );
  say(`  not stored yet (their tables come with later tasks): ${result.notStoredYet.join(", ")}`);
} catch (error) {
  process.exitCode = 1;
  process.stderr.write(`seed:demo: ${error instanceof Error ? error.message : String(error)}\n`);
} finally {
  await proxy.dispose();
}
