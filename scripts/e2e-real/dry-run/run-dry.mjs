// @ts-check
/**
 * `--dry-run`: the whole round trip against the fakes, inside `pnpm verify`.
 * The same harness code runs as against staging; only the network, the
 * clock and the sign-in page are the dry run's. One more check closes it:
 * every request the harness sent and every answer the stand-in gave matched
 * apps/api/openapi.json.
 */
import { readConfig } from "../lib/config.mjs";
import { runRoundTrip } from "../lib/run.mjs";
import { createDryRunWorld } from "./world.mjs";

/**
 * @param {object} [options]
 * @param {Partial<import("./staging-mail.mjs").Scenario>} [options.scenario]
 * @param {boolean} [options.enableTestMode]
 * @param {Record<string, string>} [options.env] Extra or changed variables.
 */
export async function runDryRun(options = {}) {
  const world = createDryRunWorld(options.scenario);
  const read = readConfig({ ...world.env, ...options.env }, { dryRun: true });
  if (!read.ok) return { world, problems: read.problems, report: null };
  const report = await runRoundTrip({
    config: read.config,
    fetch: world.fetch,
    clock: world.clock,
    signInPage: world.signInPage,
    enableTestMode: options.enableTestMode ?? false,
    dryRun: true,
  });
  const { violations } = world.staging;
  const contract = {
    id: "dry_run.contract",
    stage: /** @type {const} */ ("flow"),
    label: "Requests and answers match apps/api/openapi.json",
    detail: violations.length === 0 ? "no mismatch" : violations.slice(0, 3).join("; "),
  };
  if (violations.length === 0) report.pass(contract);
  else report.fail(contract);
  return { world, problems: [], report };
}
