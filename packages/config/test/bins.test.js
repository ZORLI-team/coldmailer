// @ts-check
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { repoRoot } from "./helpers.js";

const runIf = join(repoRoot, "packages/config/bin/ce-run-if.js");
const dir = mkdtempSync(join(tmpdir(), "ce-run-if-"));
writeFileSync(join(dir, "wrangler.jsonc"), "{}");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** @param {string[]} args */
function run(args) {
  return spawnSync(process.execPath, [runIf, ...args], { cwd: dir, encoding: "utf8" });
}

describe("ce-run-if", () => {
  it("skips, successfully, when the file is not there yet", () => {
    const result = run(["missing.jsonc", process.execPath, "-e", "process.exit(3)"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("skipped");
  });

  it("runs the command and passes on its exit code when the file exists", () => {
    expect(run(["wrangler.jsonc", process.execPath, "-e", "process.exit(3)"]).status).toBe(3);
    expect(run(["wrangler.jsonc", process.execPath, "-e", "process.exit(0)"]).status).toBe(0);
  });

  it("explains its usage when called without a command", () => {
    const result = run(["wrangler.jsonc"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("usage");
  });
});
