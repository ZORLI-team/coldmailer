// Runs in `pnpm test:workers` (not `pnpm test`): it starts Wrangler and workerd several
// times, which would slow the parallel unit tests of other packages past their timeouts.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const repoRoot = join(import.meta.dirname, "../../../../..");
const apiDir = join(repoRoot, "apps/api");
const state = mkdtempSync(join(tmpdir(), "ce-seed-demo-"));
const SCRIPT_MS = 90_000;
/** Wrangler prints its whole table again for each migration, which passes Node's 1 MB. */
const OUTPUT_MAX_BYTES = 64 * 1024 * 1024;

function seed(...args: string[]) {
  return spawnSync(process.execPath, ["scripts/seed-demo.mjs", ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: OUTPUT_MAX_BYTES,
  });
}

/** Reads the seeded local D1 back with Wrangler, as a person would: one result per statement. */
function select(sql: string): Record<string, unknown>[][] {
  const run = spawnSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "DB",
      "--local",
      "--env",
      "dev",
      "--persist-to",
      state,
      "--json",
      "--command",
      sql,
    ],
    { cwd: apiDir, encoding: "utf8", env: { ...process.env, CI: "1" } },
  );
  expect(run.status, run.stderr).toBe(0);
  return (JSON.parse(run.stdout) as { results: Record<string, unknown>[] }[]).map(
    (each) => each.results,
  );
}

afterAll(() => {
  rmSync(state, { recursive: true, force: true });
});

describe("pnpm seed:demo", () => {
  it("T-071 is a root script", async () => {
    const { readFile } = await import("node:fs/promises");
    const manifest = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts["seed:demo"]).toBe("node scripts/seed-demo.mjs");
  });

  // Each run starts Node and loads Wrangler before it reads its flags: about two
  // seconds alone, past five under the parallel Workers tests.
  it(
    "T-071 refuses to run against a remote database, before touching anything",
    () => {
      for (const flag of ["--remote", "--env=production"]) {
        const run = seed(flag, "--persist-to", state);
        expect(run.status).toBe(1);
        expect(run.stderr).toMatch(/only the local database/);
        expect(run.stdout).not.toMatch(/Executing on/);
      }
    },
    SCRIPT_MS,
  );

  it(
    "T-071 migrates and seeds a local D1 through the scoped repository, and a second run changes nothing",
    () => {
      const first = seed("--persist-to", state);
      expect(first.status, first.stderr).toBe(0);
      expect(first.stdout).toMatch(/Demo workspace ws_\w+ \(BuildBase [0-9a-f]{24}\) provisioned/);
      expect(first.stdout).toMatch(
        /InvoiceBot offer, "Agency finance lead" persona, 7 companies, 10 contacts, 5 threads/,
      );

      const second = seed("--persist-to", state);
      expect(second.status, second.stderr).toBe(0);
      expect(second.stdout).toMatch(/was already provisioned/);

      expect(
        select(
          "select resource_type, scope from resource_scopes order by resource_type; select type from outbox_events; select count(*) as n from settings",
        ),
      ).toEqual([
        [
          { resource_type: "mailbox", scope: "shared" },
          { resource_type: "mailbox", scope: "shared" },
          { resource_type: "mailbox", scope: "shared" },
          { resource_type: "offer", scope: "shared" },
          { resource_type: "persona", scope: "shared" },
        ],
        [{ type: "workspace.provisioned" }],
        [{ n: 2 }],
      ]);
    },
    SCRIPT_MS,
  );
});
