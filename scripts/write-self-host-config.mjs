#!/usr/bin/env node
// @ts-check
/**
 * `node scripts/write-self-host-config.mjs` (CR-162): writes the API's
 * `wrangler.self-host.jsonc` from build variables, for a Cloudflare build of
 * a repository that does not hold the file. `pnpm --filter @ce/api run
 * deploy:build` runs it before the deploy. It reaches no network.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildApiConfig } from "./setup-cloudflare/build-config.mjs";
import { readWranglerConfig, SELF_HOST_CONFIG } from "./setup-cloudflare/config.mjs";

const API = new URL("../apps/api/", import.meta.url);

try {
  const config = buildApiConfig(
    readWranglerConfig(fileURLToPath(new URL("wrangler.jsonc", API))),
    process.env,
  );
  writeFileSync(new URL(SELF_HOST_CONFIG, API), `${JSON.stringify(config, null, 2)}\n`);
  process.stdout.write(`Wrote apps/api/${SELF_HOST_CONFIG}.\n`);
} catch (error) {
  process.stderr.write(
    `write-self-host-config: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
