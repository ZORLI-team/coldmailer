#!/usr/bin/env node
// @ts-check
/**
 * Type-checks the package in the current folder with its tsconfig.json.
 * A package with no sources yet passes: tsc reports TS18003 ("no inputs"),
 * which here only means a later task has not added code.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

const NO_INPUTS = "TS18003";

const cwd = process.cwd();
const tsc = resolveTsc(cwd);
const result = spawnSync(process.execPath, [tsc, "--noEmit", "--pretty", "-p", "tsconfig.json"], {
  cwd,
  encoding: "utf8",
});
if (result.error) {
  process.stderr.write(`${result.error.message}\n`);
  process.exit(1);
}
const output = `${result.stdout}${result.stderr}`;
const errorCodes = [...stripVTControlCharacters(output).matchAll(/error\s+(TS\d+)/g)].map(
  (match) => match[1],
);
if (
  result.status !== 0 &&
  errorCodes.length > 0 &&
  errorCodes.every((code) => code === NO_INPUTS)
) {
  process.stdout.write("typecheck: no TypeScript sources yet\n");
  process.exit(0);
}
process.stdout.write(output);
process.exit(result.status ?? 1);

/**
 * The package's own TypeScript, falling back to the one @ce/config uses.
 * @param {string} dir
 * @returns {string}
 */
function resolveTsc(dir) {
  try {
    return createRequire(join(dir, "package.json")).resolve("typescript/bin/tsc");
  } catch {
    return createRequire(import.meta.url).resolve("typescript/bin/tsc");
  }
}
