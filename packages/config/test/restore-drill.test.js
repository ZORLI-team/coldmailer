// @ts-check
// T-067: backups and restore (F-053). scripts/restore-drill.mjs runs here
// against a fake Cloudflare account whose D1 database is a real SQLite
// database (node:sqlite) with every migration applied, and whose Time Travel
// keeps copies of it. Nothing reaches Cloudflare.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { fakeCloudflare, TOKEN } from "./fake-cloudflare.js";
import { fakeAccount, fakeD1, indexMessage, removeFakeDatabases, seed } from "./fake-d1.js";
import { at, repoRoot } from "./helpers.js";

// The scripts live at the repository root, outside every package, so they are
// loaded by their paths; the casts keep their types.
/** @type {typeof import("../../../scripts/restore-drill.mjs")} */
const drillScript = await import(pathToFileURL(join(repoRoot, "scripts/restore-drill.mjs")).href);
/** @type {typeof import("../../../scripts/setup-cloudflare/run.mjs")} */
const setupScript = await import(
  pathToFileURL(join(repoRoot, "scripts/setup-cloudflare/run.mjs")).href
);
const { DRILL_MARKER, restoreDrill } = drillScript;
afterEach(removeFakeDatabases);
/**
 * Runs the script with fakes; collects its output and the files it wrote.
 * @param {string[]} argv
 * @param {ReturnType<typeof fakeAccount>} account
 * @param {{ files?: Map<string, string>, env?: Record<string, string> }} [options]
 */
async function run(
  argv,
  account,
  { files = new Map(), env = { CLOUDFLARE_API_TOKEN: TOKEN } } = {},
) {
  /** @type {string[]} */
  const lines = [];
  let clock = 1_000_000;
  const code = await restoreDrill({
    argv,
    env,
    root: repoRoot,
    fetch: account.fetch,
    readFile: (path) => files.get(path) ?? readFileSync(path, "utf8"),
    write: (path, text) => files.set(path, text),
    say: (line) => lines.push(line),
    now: () => (clock += 1500),
  });
  return { code, output: lines.join("\n"), files };
}

/** @param {import("node:sqlite").DatabaseSync} db @param {string} word */
const searchFor = (db, word) =>
  db.prepare("SELECT rowid FROM inbox_search WHERE inbox_search MATCH ?").all(word).length;

// Each test applies every migration to a SQLite file, which on a busy CI runner
// passes Vitest's default of five seconds (CR-165).
const DRILL_TIMEOUT_MS = 30_000;

describe("scripts/restore-drill.mjs", { timeout: DRILL_TIMEOUT_MS }, () => {
  it("AC-F053-1 the drill restores D1 to its bookmark with Time Travel and finds the search index whole", async () => {
    const d1 = fakeD1();
    indexMessage(d1.db, "msg_1", "Hello from Acme");
    indexMessage(d1.db, "msg_2", "Pricing question");
    const account = fakeAccount(d1);
    const { code, output } = await run(["drill", "--overwrite", "zorli"], account);
    expect(output).toContain("Drill passed");
    expect(code).toBe(0);
    expect(d1.restores).toEqual(["00000001-bookmark"]);
    const marker = d1.db.prepare("SELECT name FROM sqlite_master WHERE name = ?").all(DRILL_MARKER);
    expect(marker).toEqual([]);
    expect(output).toContain("Every table holds the same number of rows as before.");
    expect(output).toContain("search index is whole");
    expect(output).toContain("To undo: --bookmark=00000002-bookmark");
    expect(searchFor(d1.db, "pipeline")).toBe(2);
    expect(output).not.toContain(TOKEN);
  });

  it("AC-F053-3 the drill prints how long each step and the whole drill took", async () => {
    const d1 = fakeD1();
    const { output } = await run(["drill", "--overwrite", "zorli"], fakeAccount(d1));
    for (const step of [
      "read the database",
      "note the restore point",
      "change the database",
      "restore with Time Travel",
      "check the restored database",
      "total",
    ])
      expect(output).toMatch(new RegExp(`^  ${step}\\s+\\d+\\.\\d s$`, "m"));
  });

  it("AC-F053-3 the drill runs only on a database named twice, and changes nothing otherwise", async () => {
    const d1 = fakeD1();
    const account = fakeAccount(d1);
    const refused = await run(["drill"], account);
    expect(refused.code).toBe(2);
    expect(refused.output).toContain("--overwrite zorli");
    const wrong = await run(["drill", "--overwrite", "zorli-staging"], account);
    expect(wrong.code).toBe(2);
    expect(account.calls).toEqual([]);
    expect(d1.restores).toEqual([]);
  });

  it("AC-F053-1 check finds a damaged search index, rebuild-search makes it whole and searchable again", async () => {
    const d1 = fakeD1();
    indexMessage(d1.db, "msg_1", "Hello from Acme");
    indexMessage(d1.db, "msg_2", "Pricing question");
    d1.db.exec("DELETE FROM inbox_search_data WHERE id > 1");
    const account = fakeAccount(d1);
    const check = await run(["check"], account);
    expect(check.code).toBe(1);
    expect(check.output).toContain("Search index NOT whole");
    const rebuild = await run(["rebuild-search"], account);
    expect(rebuild.output).toContain("Search index whole: 2 entries for 2 messages");
    expect(rebuild.code).toBe(0);
    expect(searchFor(d1.db, "pricing")).toBe(1);
    expect(searchFor(d1.db, "acme")).toBe(1);
    // The triggers work again: a new message is indexed, a deleted one leaves.
    indexMessage(d1.db, "msg_3", "Acme follow-up");
    expect(searchFor(d1.db, "acme")).toBe(2);
    d1.db.exec("DELETE FROM inbox_search_documents WHERE message_id = 'msg_1'");
    expect(searchFor(d1.db, "acme")).toBe(1);
    expect((await run(["check"], account)).code).toBe(0);
  });

  it("AC-F053-1 rebuild-search makes a missing index again from migration 0011", async () => {
    const d1 = fakeD1();
    indexMessage(d1.db, "msg_1", "Hello from Acme");
    d1.db.exec("DROP TABLE inbox_search");
    const account = fakeAccount(d1);
    expect((await run(["check"], account)).output).toContain("the inbox_search index is missing");
    const rebuild = await run(["rebuild-search"], account);
    expect(rebuild.code).toBe(0);
    expect(searchFor(d1.db, "hello")).toBe(1);
  });

  it("AC-F053-1 rebuild-search leaves a whole index alone unless forced", async () => {
    const d1 = fakeD1();
    indexMessage(d1.db, "msg_1", "Hello from Acme");
    const account = fakeAccount(d1);
    const { code, output } = await run(["rebuild-search"], account);
    expect(code).toBe(0);
    expect(output).toContain("Nothing to rebuild");
    expect(searchFor(d1.db, "pipeline")).toBe(1);
  });

  it("CR-094 keep and reapply bring back suppressions and person deletions made after the restore point", async () => {
    const d1 = fakeD1();
    const hash = (/** @type {string} */ n) => n.repeat(64);
    const suppression = (/** @type {string} */ h, /** @type {number} */ when) =>
      seed(d1.db, "suppressions", {
        workspace_id: null,
        created_at: when,
        updated_at: when,
        address_hash: h,
        reason: "unsubscribed",
        source_workspace_id: "ws_1",
        suppressed_at: when,
      });
    suppression(hash("a"), 1_000);
    seed(d1.db, "contacts", { id: "ct_gone", workspace_id: "ws_1", created_at: 1_000 });
    seed(d1.db, "settings", {
      workspace_id: "ws_1",
      section: "workspace",
      value: JSON.stringify({ buildBaseWorkspaceId: "0123456789abcdef01234567", status: "active" }),
    });
    const restorePoint = d1.mark();
    // After the restore point: an unsubscribe and a person deleted (suppressed first).
    suppression(hash("b"), 5_000);
    seed(d1.db, "suppressions", {
      workspace_id: null,
      created_at: 6_000,
      updated_at: 6_000,
      address_hash: hash("c"),
      reason: "deleted",
      source_workspace_id: "ws_1",
      suppressed_at: 6_000,
    });
    d1.db.exec("DELETE FROM contacts WHERE id = 'ct_gone'");
    seed(d1.db, "outbox_events", {
      id: "evt_1",
      workspace_id: "ws_1",
      created_at: 6_000,
      type: "person.deleted",
      version: 1,
      payload: JSON.stringify({ contactIds: ["ct_gone"], addressHashes: [hash("c")] }),
    });
    const account = fakeAccount(d1);
    const files = new Map();
    const kept = await run(["keep", "--since", "4", "--out", "/kept.json"], account, { files });
    expect(kept.code).toBe(0);
    expect(kept.output).toContain("2 suppression(s) and 1 person deletion(s)");
    const text = files.get("/kept.json") ?? "";
    expect(text).not.toMatch(/@/);

    d1.restore(restorePoint);
    expect(d1.db.prepare("SELECT COUNT(*) AS n FROM suppressions").get()?.["n"]).toBe(1);
    const reapplied = await run(["reapply", "--file", "/kept.json"], account, { files });
    expect(reapplied.code).toBe(0);
    expect(reapplied.output).toContain("Suppressions: 2 kept, 2 put back");
    const reasons = d1.db
      .prepare("SELECT reason FROM suppressions ORDER BY address_hash")
      .all()
      .map((row) => row["reason"]);
    expect(reasons).toEqual(["unsubscribed", "unsubscribed", "deleted"]);
    expect(reapplied.output).toContain(
      'workspace ws_1 (X-Workspace-Id 0123456789abcdef01234567)  {"contactId":"ct_gone"}',
    );
    // Running it again puts nothing back twice.
    const again = await run(["reapply", "--file", "/kept.json"], account, { files });
    expect(again.output).toContain("Suppressions: 2 kept, 0 put back");
  });

  it("refuses to run without a token, a known command or a database it can find", async () => {
    const account = fakeAccount(fakeD1());
    expect((await run(["check"], account, { env: {} })).output).toContain(
      "Set CLOUDFLARE_API_TOKEN",
    );
    expect((await run(["restore"], account)).code).toBe(2);
    const missing = await run(["check", "--database", "elsewhere"], account);
    expect(missing.code).toBe(2);
    expect(missing.output).toContain("No D1 database named elsewhere");
  });

  it("AC-F053-2 the setup script says R2 has no object versioning and points to the restore guide", async () => {
    /** @type {string[]} */
    const lines = [];
    const code = await setupScript.setupCloudflare({
      argv: ["--dry-run"],
      env: { CLOUDFLARE_API_TOKEN: TOKEN },
      root: repoRoot,
      fetch: fakeCloudflare().fetch,
      run: () => 1,
      write: () => {
        throw new Error("a dry run writes nothing");
      },
      say: (line) => lines.push(line),
    });
    expect(code).toBe(0);
    expect(lines.join("\n")).toContain(
      "R2 bucket zorli: Cloudflare R2 has no object versioning to turn on; docs/operations/restore.md",
    );
  });

  it("AC-F053-1 the guide restores D1 with Time Travel and rebuilds the search index", () => {
    const guide = readFileSync(at("docs/operations/restore.md"), "utf8");
    expect(guide).toContain("wrangler d1 time-travel restore");
    expect(guide).toContain("node scripts/restore-drill.mjs rebuild-search");
    for (const command of ["check", "drill", "keep", "reapply"])
      expect(guide).toContain(`node scripts/restore-drill.mjs ${command}`);
  });
});
