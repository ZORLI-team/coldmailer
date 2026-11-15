/**
 * Regenerates src/generated/ from apps/api/openapi.json (AC-F016-1):
 *
 *   pnpm --filter @ce/client generate
 *
 * Run it after `node apps/api/src/http/openapi/write-openapi.js`; `pnpm verify`
 * fails while the committed files are stale.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GENERATED_DIR, generateClientFiles } from "./openapi/generate-files.ts";

const files = await generateClientFiles();
mkdirSync(GENERATED_DIR, { recursive: true });
for (const name of readdirSync(GENERATED_DIR))
  if (!(name in files)) rmSync(join(GENERATED_DIR, name));
for (const [name, text] of Object.entries(files)) writeFileSync(join(GENERATED_DIR, name), text);
process.stdout.write(`wrote ${Object.keys(files).length} files to ${GENERATED_DIR}\n`);
