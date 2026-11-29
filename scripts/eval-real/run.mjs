// @ts-check
/**
 * `pnpm eval:real`: scores triage, drafting, fit, angles and suggested
 * commitments with the real model (staging's Workers AI) on the owner's sets
 * in data/eval/, outside `pnpm verify`, and prints the results for the gate
 * notes (T-049 step 4, CR-052, CR-054, CR-075, CR-133;
 * docs/EVALUATION-DATA.md). The work happens in
 * apps/api/src/features/fit/eval/real/main.ts, beside the pipelines it
 * scores (nothing imports from apps/*, so this script starts it as its own
 * process). Node 22 runs the TypeScript directly.
 *
 *   CLOUDFLARE_ACCOUNT_ID=<account> CLOUDFLARE_API_TOKEN=<token> pnpm eval:real
 *   pnpm eval:real -- --only=fit --limit=10 --synthetic --json
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const API_DIR = fileURLToPath(new URL("../../apps/api", import.meta.url));
const result = spawnSync(
  process.execPath,
  ["src/features/fit/eval/real/main.ts", ...process.argv.slice(2)],
  { cwd: API_DIR, stdio: "inherit" },
);
process.exit(result.status ?? 1);
