/** `pnpm seed:demo` against a stack's local D1: the running example, as a person seeds `pnpm dev`. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { OUTPUT_MAX_BYTES, type Stack } from "./stack.ts";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

export function seedDemoDatabase(stack: Pick<Stack, "statePath">): void {
  const run = spawnSync("node", ["scripts/seed-demo.mjs", "--persist-to", stack.statePath], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: OUTPUT_MAX_BYTES,
  });
  if (run.status !== 0) throw new Error(`seed:demo failed:\n${run.stdout}${run.stderr}`);
}
