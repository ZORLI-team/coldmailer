#!/usr/bin/env node
// @ts-check
/**
 * `node scripts/setup-cloudflare.mjs` (T-066, F-051): sets up a self-hosted
 * instance in your own Cloudflare account. It creates every resource the
 * Workers need (D1, R2, KV, Queues, Vectorize, AI Gateway; Durable Object
 * namespaces and Workflows are made by the first deploy, which `--deploy`
 * runs, migrations first), writes `wrangler.self-host.jsonc` for the API and
 * the app, and prints what it did. `--dry-run` only reads. `--help` explains
 * the flags; docs/self-hosting/README.md walks through the whole setup.
 *
 * It needs CLOUDFLARE_API_TOKEN in your shell (and CLOUDFLARE_ACCOUNT_ID or
 * `--account-id` when the token sees more than one account). The token is
 * passed to Cloudflare's API and to Wrangler only; it is never printed or
 * written.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setupCloudflare } from "./setup-cloudflare/run.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

try {
  const code = await setupCloudflare({
    argv: process.argv.slice(2),
    env: process.env,
    root: ROOT,
    fetch: (input, init) => fetch(input, init),
    run: (command, args, env) =>
      spawnSync(command, args, { cwd: ROOT, env, stdio: "inherit" }).status ?? 1,
    write: (path, text) => writeFileSync(path, text),
    say: (line) => process.stdout.write(`${line}\n`),
  });
  process.exitCode = code;
} catch (error) {
  process.stderr.write(
    `setup-cloudflare: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
