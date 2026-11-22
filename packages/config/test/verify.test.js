// @ts-check
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listWorkspacePackages, readJson } from "../src/workspace.js";
import { repoRoot } from "./helpers.js";

const VERIFY_STEPS = ["format:check", "lint", "typecheck", "test", "test:workers", "budget"];
const E2E_PACKAGES = ["@ce/app", "@ce/ui", "@ce/client"];
const BUILD_COMMAND =
  "pnpm verify && pnpm --filter @ce/app exec playwright install chromium && pnpm --workspace-root run test:e2e && pnpm build";

/**
 * @param {Record<string, unknown>} manifest
 * @returns {Record<string, string>}
 */
function scriptsOf(manifest) {
  return /** @type {Record<string, string>} */ (manifest["scripts"] ?? {});
}

/** Rows of the build-settings table in docs/deploy.md, keyed by setting name. */
function deploySettings() {
  const text = readFileSync(join(repoRoot, "docs/deploy.md"), "utf8");
  /** @type {Map<string, string[]>} */
  const rows = new Map();
  for (const line of text.split("\n")) {
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim().replace(/^`|`$/g, ""));
    const [name, ...values] = cells;
    if (name && values.length > 0) rows.set(name, values);
  }
  return rows;
}

const apps = listWorkspacePackages(repoRoot).filter((pkg) => pkg.dir.startsWith("apps/"));

describe("the Cloudflare build runs pnpm verify", () => {
  it("AC-F001-3 pnpm verify runs format, lint, typecheck, unit tests, Workers tests and budgets, stopping at the first failure", () => {
    const verify = scriptsOf(readJson(join(repoRoot, "package.json")))["verify"] ?? "";
    const steps = verify.split("&&").map((step) => step.trim());
    expect(steps).toEqual(VERIFY_STEPS.map((step) => `pnpm ${step}`));
  });

  it("AC-F001-3 every verify step is a root script", () => {
    const scripts = scriptsOf(readJson(join(repoRoot, "package.json")));
    for (const step of VERIFY_STEPS) expect(scripts[step], step).toBeTruthy();
  });

  it.each(apps.map((pkg) => [pkg.dir, pkg.manifest]))(
    "AC-F001-3 %s runs the workspace verify from its own folder",
    (_dir, manifest) => {
      expect(scriptsOf(manifest)["verify"]).toBe("pnpm --workspace-root run verify");
    },
  );

  it("AC-F001-3 docs/deploy.md sets every Worker's build command to verify before build", () => {
    const settings = deploySettings();
    const roots = settings.get("Root directory") ?? [];
    const builds = settings.get("Build command") ?? [];
    expect(roots.length).toBeGreaterThan(0);
    expect(builds).toEqual(roots.map(() => BUILD_COMMAND));
    for (const root of roots) expect(apps.map((pkg) => pkg.dir)).toContain(root);
  });

  it("CL-GATE-02 the root test:e2e runs the app, ui and client browser suites one at a time, uncached", () => {
    const scripts = scriptsOf(readJson(join(repoRoot, "package.json")));
    expect(scripts["test:e2e"]).toBe("turbo run test:e2e --concurrency=1");
    const turbo = /** @type {{ tasks: Record<string, { cache?: boolean }> }} */ (
      readJson(join(repoRoot, "turbo.json"))
    );
    expect(turbo.tasks["test:e2e"]?.cache).toBe(false);
    const withE2e = listWorkspacePackages(repoRoot)
      .filter((pkg) => scriptsOf(pkg.manifest)["test:e2e"])
      .map((pkg) => /** @type {string} */ (pkg.manifest["name"]));
    expect(withE2e.sort()).toEqual([...E2E_PACKAGES].sort());
  });

  it("AC-F001-3 the deploy command deploys only through the app's own script", () => {
    const deploys = deploySettings().get("Deploy command") ?? [];
    expect(deploys.length).toBeGreaterThan(0);
    for (const command of deploys) expect(command).toBe("pnpm run deploy");
  });
});
