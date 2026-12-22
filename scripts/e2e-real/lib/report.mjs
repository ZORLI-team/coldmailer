// @ts-check
/**
 * The round trip's report: one line per check, in the order they ran, with
 * a short detail (ids, statuses, never a token or a message body), then a
 * verdict. `--json` prints the same as JSON for the G1 gate's notes.
 */

import { BRAND } from "@ce/brand";

/** @typedef {"pass" | "fail" | "skip"} CheckStatus */

/**
 * @typedef {object} Check
 * @property {string} id A stable name, for example `precondition.test_mode`.
 * @property {"precondition" | "flow" | "delivery"} stage
 * @property {CheckStatus} status
 * @property {string} label
 * @property {string} detail
 */

/**
 * @typedef {object} Report
 * @property {(check: Omit<Check, "status">) => void} pass
 * @property {(check: Omit<Check, "status">) => void} fail
 * @property {(check: Omit<Check, "status">) => void} skip
 * @property {(key: string, value: string) => void} note Ids and facts worth keeping.
 * @property {() => readonly Check[]} checks
 * @property {() => boolean} ok
 * @property {() => string} text
 * @property {() => object} json
 */

const MARK = /** @type {const} */ ({ pass: "PASS", fail: "FAIL", skip: "SKIP" });
const STAGE_TITLE = /** @type {const} */ ({
  precondition: "Preconditions",
  flow: "Round trip",
  delivery: "Delivery checks",
});

/**
 * @param {{ runId: string, target: string, dryRun: boolean, startedAt: number }} run
 * @returns {Report}
 */
export function createReport(run) {
  /** @type {Check[]} */
  const checks = [];
  /** @type {Map<string, string>} */
  const notes = new Map();
  /** @param {CheckStatus} status */
  const add = (status) => (/** @type {Omit<Check, "status">} */ check) => {
    checks.push({ ...check, status });
  };
  const ok = () =>
    checks.length > 0 &&
    checks.every((check) => check.status === "pass") &&
    checks.some((check) => check.stage === "flow");

  return {
    pass: add("pass"),
    fail: add("fail"),
    skip: add("skip"),
    note: (key, value) => void notes.set(key, value),
    checks: () => checks,
    ok,
    text() {
      const lines = [
        `${BRAND.name} real round trip, run ${run.runId}`,
        run.dryRun
          ? `DRY RUN against the fakes of @ce/testing: no real mailbox, Google account or staging was used.`
          : `Against ${run.target}, started ${new Date(run.startedAt).toISOString()}.`,
      ];
      for (const stage of /** @type {const} */ (["precondition", "flow", "delivery"])) {
        const inStage = checks.filter((check) => check.stage === stage);
        if (inStage.length === 0) continue;
        lines.push("", STAGE_TITLE[stage]);
        for (const check of inStage)
          lines.push(
            `  ${MARK[check.status]}  ${check.label}${check.detail ? `: ${check.detail}` : ""}`,
          );
      }
      if (notes.size > 0) {
        lines.push("", "Records");
        for (const [key, value] of notes) lines.push(`  ${key}: ${value}`);
      }
      const passed = checks.filter((check) => check.status === "pass").length;
      const failed = checks.filter((check) => check.status === "fail");
      lines.push(
        "",
        ok()
          ? `Result: PASSED (${passed} of ${checks.length} checks).`
          : `Result: FAILED (${passed} of ${checks.length} checks passed; failed: ${
              failed.map((check) => check.id).join(", ") || "none ran"
            }).`,
      );
      return `${lines.join("\n")}\n`;
    },
    json: () => ({
      runId: run.runId,
      target: run.target,
      dryRun: run.dryRun,
      startedAt: new Date(run.startedAt).toISOString(),
      passed: ok(),
      checks,
      records: Object.fromEntries(notes),
    }),
  };
}
