// @ts-check
/**
 * One round trip: preconditions first, then the flow, into one report. The
 * network, the clock and the sign-in page are passed in, so the same code
 * runs against staging (a person's run) and against the fakes (--dry-run).
 */
import { BRAND } from "@ce/brand";
import { randomBytes } from "node:crypto";
import { apiSession } from "./api.mjs";
import { runFlow } from "./flow.mjs";
import { prospectGmail } from "./gmail.mjs";
import { checkPreconditions } from "./preconditions.mjs";
import { createReport } from "./report.mjs";

/**
 * @typedef {object} RunOptions
 * @property {import("./config.mjs").RoundTripConfig} config
 * @property {import("./api.mjs").Fetch} fetch
 * @property {import("./wait.mjs").Clock} clock
 * @property {import("./sign-in.mjs").SignInPage} signInPage
 * @property {boolean} enableTestMode
 * @property {boolean} dryRun
 * @property {string} [runId]
 */

/** A short id that makes this run's sequence, subject and thread its own. */
export function newRunId() {
  return `rt${randomBytes(5).toString("hex")}`;
}

/**
 * @param {RunOptions} options
 * @returns {Promise<import("./report.mjs").Report>}
 */
export async function runRoundTrip(options) {
  const { config, fetch, clock } = options;
  const runId = options.runId ?? newRunId();
  const report = createReport({
    runId,
    target: config.apiUrl,
    dryRun: options.dryRun,
    startedAt: clock.now(),
  });
  const ctx = {
    config,
    api: apiSession({ fetch, baseUrl: config.apiUrl }),
    gmail: prospectGmail({ fetch, google: config.prospectGoogle }),
    fetch,
    clock,
    report,
    signInPage: options.signInPage,
    enableTestMode: options.enableTestMode,
    runId,
  };
  const mailbox = await checkPreconditions(ctx);
  if (mailbox === null) return report;
  await runFlow({ ...ctx, mailbox, subject: `${BRAND.name} round trip ${runId}` });
  return report;
}
