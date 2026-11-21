#!/usr/bin/env node
// @ts-check
/**
 * ce-run-if <path> <command> [args...]
 *
 * Runs the command when <path> exists in the current folder; otherwise says
 * the step is skipped. Package scripts use it for tools whose config file a
 * later task creates (for example apps/api/wrangler.jsonc).
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename } from "node:path";

const [required, command, ...args] = process.argv.slice(2);
if (!required || !command) {
  process.stderr.write("usage: ce-run-if <path> <command> [args...]\n");
  process.exit(2);
}
if (!existsSync(required)) {
  process.stdout.write(`skipped: ${basename(process.cwd())}/${required} does not exist yet\n`);
  process.exit(0);
}
const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" });
if (result.error) {
  process.stderr.write(`${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
