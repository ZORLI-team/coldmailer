// @ts-check
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { listWorkspacePackages } from "../src/workspace.js";
import { repoRoot } from "./helpers.js";

const typecheckBin = join(repoRoot, "packages/config/bin/ce-typecheck.js");
const packages = listWorkspacePackages(repoRoot);

/**
 * @param {string} tsconfigPath
 * @returns {ts.CompilerOptions}
 */
function compilerOptions(tsconfigPath) {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    tsconfigPath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
      },
    },
  );
  if (!parsed) throw new Error(`cannot read ${tsconfigPath}`);
  return parsed.options;
}

/** @type {string[]} */
const tempDirs = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/**
 * Type-checks one file (or, given null, no files) under the base preset
 * with the repository's typecheck command.
 * @param {string | null} source
 */
function typecheckSnippet(source) {
  const dir = mkdtempSync(join(tmpdir(), "ce-ts-"));
  tempDirs.push(dir);
  const base = join(repoRoot, "packages/config/tsconfig/base.json");
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ extends: base, include: ["*.ts"] }));
  if (source !== null) writeFileSync(join(dir, "snippet.ts"), source);
  return spawnSync(process.execPath, [typecheckBin], { cwd: dir, encoding: "utf8" });
}

describe("strict TypeScript", () => {
  it("finds every package listed in pnpm-workspace.yaml", () => {
    expect(packages.map((pkg) => pkg.dir)).toEqual(
      expect.arrayContaining([
        "apps/api",
        "apps/app",
        "packages/config",
        "packages/core",
        "packages/db",
      ]),
    );
  });

  it.each(packages.map((pkg) => [pkg.dir]))(
    "AC-F001-4 %s type-checks in strict mode with noUncheckedIndexedAccess",
    (dir) => {
      const options = compilerOptions(join(repoRoot, dir, "tsconfig.json"));
      expect(options.strict).toBe(true);
      expect(options.noUncheckedIndexedAccess).toBe(true);
    },
  );

  it.each(packages.map((pkg) => [pkg.dir, pkg.manifest]))(
    "AC-F001-4 %s has a typecheck script that pnpm typecheck runs",
    (_dir, manifest) => {
      const scripts = /** @type {Record<string, string>} */ (manifest["scripts"]);
      expect(scripts["typecheck"]).toMatch(/ce-typecheck/);
    },
  );

  it("AC-F001-4 an unchecked index access fails type checking", () => {
    const result = typecheckSnippet(
      "const list: string[] = [];\nexport const first: string = list[0];\n",
    );
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("TS2322");
  });

  it("AC-F001-4 an implicit any fails type checking", () => {
    const result = typecheckSnippet("export function twice(value) { return value * 2; }\n");
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("TS7006");
  });

  it("passes a package that has no sources yet", () => {
    const result = typecheckSnippet(null);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("no TypeScript sources yet");
  });
});
