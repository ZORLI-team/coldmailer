#!/usr/bin/env node
// @ts-check
/**
 * Checks the bundle budgets. Each app is built into a temporary folder and
 * measured gzip-compressed; an app that has no build config yet is skipped.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appInitialJsKb, judge, workerBundleKb } from "../src/budget.js";
import { policyNumber, readPolicyConstants } from "../src/policy.js";
import { requireRepoRoot } from "../src/workspace.js";

/** @typedef {import("../src/budget.js").BudgetResult} BudgetResult */

const root = requireRepoRoot(process.cwd());
const constants = readPolicyConstants(root);

const checks = [
  {
    name: "API Worker bundle (gzip)",
    dir: "apps/api",
    markers: ["wrangler.jsonc"],
    limitKb: policyNumber(constants, "API_BUNDLE_MAX_KB"),
    /** @param {string} out */
    build: (out) => ["wrangler", "deploy", "--dry-run", "--outdir", out],
    measure: workerBundleKb,
  },
  {
    name: "App initial JavaScript (gzip)",
    dir: "apps/app",
    markers: ["vite.config.ts", "vite.config.mts", "vite.config.js"],
    limitKb: policyNumber(constants, "APP_INITIAL_JS_MAX_KB"),
    /** @param {string} out */
    build: (out) => ["vite", "build", "--outDir", out, "--emptyOutDir"],
    measure: appInitialJsKb,
  },
];

/** @type {BudgetResult[]} */
const results = [];
for (const check of checks) {
  const appDir = join(root, check.dir);
  if (!check.markers.some((marker) => existsSync(join(appDir, marker)))) {
    results.push({
      name: check.name,
      status: "skipped",
      detail: `${check.dir} has no build config yet`,
    });
    continue;
  }
  const out = mkdtempSync(join(tmpdir(), "ce-budget-"));
  try {
    const [command = "", ...args] = check.build(out);
    const built = spawnSync("pnpm", ["exec", command, ...args], {
      cwd: appDir,
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    if (built.status !== 0) {
      process.stderr.write(`${built.stdout}${built.stderr}`);
      results.push({ name: check.name, status: "over", detail: `build failed in ${check.dir}` });
      continue;
    }
    results.push(judge(check.name, check.measure(out), check.limitKb));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

for (const result of results)
  process.stdout.write(`${result.status.padEnd(7)} ${result.name}: ${result.detail}\n`);
process.exit(results.some((result) => result.status === "over") ? 1 : 0);
