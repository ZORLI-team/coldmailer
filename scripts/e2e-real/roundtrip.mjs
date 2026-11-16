// @ts-check
/**
 * `pnpm e2e:real` (T-073): the real mailbox round trip a person runs against
 * staging with the two Google test users. It checks the preconditions
 * first, then sends a two-step test sequence's first step to the prospect
 * test user, replies as the prospect through the Gmail API, and checks
 * triage, stop-on-reply, drafting, approval and the in-thread reply. It
 * prints a report and exits 0 only when every check passed.
 *
 *   pnpm e2e:real                      the real run (variables: docs/staging.md)
 *   pnpm e2e:real --dry-run            the same run against the fakes, no network
 *   pnpm e2e:real --enable-test-mode   turn test mode on for the sender if it is off
 *   pnpm e2e:real --json               the report as JSON
 *
 * Only TEST_PROSPECT_EMAIL is ever emailed, and only after the prospect's
 * Gmail has answered as that address. Node 22 runs the TypeScript of
 * @ce/core and @ce/client directly.
 */
import { readConfig } from "./lib/config.mjs";
import { problemOf } from "./lib/preconditions.mjs";
import { runRoundTrip } from "./lib/run.mjs";
import { browserSignIn } from "./lib/sign-in.mjs";
import { MS_PER_MINUTE, realClock } from "./lib/wait.mjs";
import { runDryRun } from "./dry-run/run-dry.mjs";

const FLAGS = ["--dry-run", "--enable-test-mode", "--json", "--help"];
const EXIT_CONFIGURATION = 2;

/** @param {string} text */
function say(text) {
  process.stdout.write(`${text}\n`);
}

/** @param {string} text */
function complain(text) {
  process.stderr.write(`e2e:real: ${text}\n`);
}

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const unknown = args.filter((arg) => !FLAGS.includes(arg));
if (unknown.length > 0 || args.includes("--help")) {
  if (unknown.length > 0) complain(`unknown option ${unknown.join(", ")}`);
  say("Usage: pnpm e2e:real [--dry-run] [--enable-test-mode] [--json]");
  say('Variables: docs/staging.md, section "Real mailbox round trip".');
  process.exit(unknown.length > 0 ? EXIT_CONFIGURATION : 0);
}
const json = args.includes("--json");
const enableTestMode = args.includes("--enable-test-mode");

try {
  /** @type {import("./lib/report.mjs").Report} */
  let report;
  if (args.includes("--dry-run")) {
    const dry = await runDryRun({ enableTestMode });
    if (dry.report === null) {
      for (const problem of dry.problems) complain(problem);
      process.exit(EXIT_CONFIGURATION);
    }
    report = dry.report;
  } else {
    const read = readConfig(process.env, { dryRun: false });
    if (!read.ok) {
      for (const problem of read.problems) complain(problem);
      complain('see docs/staging.md, "Real mailbox round trip", for every variable.');
      process.exit(EXIT_CONFIGURATION);
    }
    const { config } = read;
    report = await runRoundTrip({
      config,
      fetch: (url, init) => globalThis.fetch(url, init),
      clock: realClock,
      signInPage: browserSignIn({
        port: config.signInPort,
        waitMs: config.waitMinutes * MS_PER_MINUTE,
        say,
      }),
      enableTestMode,
      dryRun: false,
    });
  }
  say(json ? JSON.stringify(report.json(), null, 2) : report.text());
  process.exitCode = report.ok() ? 0 : 1;
} catch (error) {
  complain(problemOf(error));
  process.exitCode = 1;
}
