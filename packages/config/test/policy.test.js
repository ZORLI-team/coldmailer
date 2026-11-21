// @ts-check
import { describe, expect, it } from "vitest";
import { parsePolicyConstants, policyNumber, readPolicyConstants } from "../src/policy.js";
import { repoRoot } from "./helpers.js";

const SAMPLE = [
  "| Name | Value | Unit | Scope | Meaning |",
  "| --- | --- | --- | --- | --- |",
  "| `DAILY_CAP_WARMED` | `30` | emails/day | workspace | Default daily sends. |",
  '| `SEND_WINDOW_START` | `"08:00"` | local time | workspace | Start. |',
  "| `RETRY_DELAYS_SECONDS` | `[10, 30]` | seconds | fixed | Retries. |",
].join("\n");

describe("policy constants", () => {
  it("parses numbers, strings and lists from the CONSTANTS.md table", () => {
    const constants = parsePolicyConstants(SAMPLE);
    expect(constants.get("DAILY_CAP_WARMED")).toBe(30);
    expect(constants.get("SEND_WINDOW_START")).toBe("08:00");
    expect(constants.get("RETRY_DELAYS_SECONDS")).toEqual([10, 30]);
    expect(constants.size).toBe(3);
  });

  it("rejects a constant listed twice", () => {
    expect(() =>
      parsePolicyConstants(`${SAMPLE}\n| \`DAILY_CAP_WARMED\` | \`20\` | x | y | z |`),
    ).toThrow(/twice/);
  });

  it("reads the real file, including the budgets tooling needs", () => {
    const constants = readPolicyConstants(repoRoot);
    for (const name of ["FILE_MAX_LINES", "API_BUNDLE_MAX_KB", "APP_INITIAL_JS_MAX_KB"]) {
      expect(policyNumber(constants, name)).toBeGreaterThan(0);
    }
  });

  it("refuses a value that is not a number where a number is needed", () => {
    expect(() => policyNumber(parsePolicyConstants(SAMPLE), "SEND_WINDOW_START")).toThrow(
      /not a number/,
    );
  });
});
