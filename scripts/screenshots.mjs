// @ts-check
/**
 * `pnpm screenshots`: saves a screenshot of every app screen, light and dark
 * at 375, 834 and 1280 px, to docs/screenshots/<screen>/ (decision D-024). The
 * work happens in apps/app/e2e/screenshots.ts, beside the app's browser
 * checks whose local stack it reuses (nothing imports from apps/*, so this
 * script starts it as its own process). Node 22 runs the TypeScript directly.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const APP_DIR = fileURLToPath(new URL("../apps/app", import.meta.url));
const result = spawnSync(process.execPath, ["e2e/screenshots.ts"], {
  cwd: APP_DIR,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
