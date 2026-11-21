#!/usr/bin/env node
// @ts-check
/**
 * Regenerates tokens.css, values.gen.ts, components.css and shadcn-theme.css
 * from design/system/. Run after the design system changes:
 * `pnpm --filter @ce/ui generate`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { renderAll } from "./styles-source.mjs";

const root = join(import.meta.dirname, "..");
for (const [file, text] of Object.entries(await renderAll())) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
  process.stdout.write(`wrote packages/ui/${file}\n`);
}
