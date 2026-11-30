// @ts-check
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { policyNumber, readPolicyConstants } from "../src/policy.js";
import { at, realConfigFile, repoRoot } from "./helpers.js";

const eslint = new ESLint({ cwd: repoRoot, overrideConfigFile: realConfigFile });

/**
 * Severity (0, 1, 2) of a rule for a file, or undefined when not configured.
 * @param {string} rel
 * @param {string} ruleId
 * @returns {Promise<number | undefined>}
 */
async function severity(rel, ruleId) {
  const config = /** @type {{ rules?: Record<string, unknown> }} */ (
    await eslint.calculateConfigForFile(at(rel))
  );
  const entry = config.rules?.[ruleId];
  const level = Array.isArray(entry) ? entry[0] : entry;
  return typeof level === "number" ? level : undefined;
}

describe("the real lint configuration", () => {
  it("CL-CODE-07 caps file length at FILE_MAX_LINES from docs/plan/CONSTANTS.md", async () => {
    const calculated = /** @type {unknown} */ (
      await eslint.calculateConfigForFile(at("packages/core/src/index.ts"))
    );
    const config = /** @type {{ rules: Record<string, [number, { max: number }]> }} */ (calculated);
    expect(config.rules["max-lines"]?.[1].max).toBe(
      policyNumber(readPolicyConstants(repoRoot), "FILE_MAX_LINES"),
    );
  });

  it.each([
    ["apps/api/src/index.ts", "ce/import-boundaries"],
    ["apps/api/src/index.ts", "ce/no-magic-policy"],
    ["apps/api/src/index.ts", "no-console"],
    ["apps/api/src/index.ts", "@typescript-eslint/no-explicit-any"],
    ["apps/api/src/index.ts", "@typescript-eslint/no-non-null-assertion"],
    ["apps/api/src/index.ts", "@typescript-eslint/no-floating-promises"],
    ["apps/api/src/index.test.ts", "ce/no-skipped-tests"],
    ["packages/core/src/ids/index.ts", "ce/todo-task-id"],
    ["packages/core/src/ids/index.ts", "ce/no-commented-code"],
    ["packages/core/src/ids/index.ts", "ce/disable-needs-decision"],
    ["packages/core/src/ids/index.ts", "ce/filename-case"],
    ["apps/app/src/routes/inbox/index.tsx", "ce/no-raw-design-values"],
    ["apps/app/src/routes/inbox/index.tsx", "ce/no-literal-ui-strings"],
    ["apps/app/src/routes/inbox/index.tsx", "no-restricted-globals"],
    ["packages/ui/src/components/button.tsx", "ce/no-raw-design-values"],
  ])("turns on for %s: %s", async (rel, ruleId) => {
    expect(await severity(rel, ruleId)).toBe(2);
  });

  it.each([
    ["apps/api/src/index.test.ts", "ce/no-magic-policy"],
    ["packages/core/src/constants/index.ts", "ce/no-magic-policy"],
    ["packages/core/src/logger/index.ts", "no-console"],
  ])("turns off for %s: %s", async (rel, ruleId) => {
    expect(await severity(rel, ruleId)).toBe(0);
  });

  it.each([
    ["apps/api/src/index.ts", "ce/no-raw-design-values"],
    ["apps/api/src/index.ts", "ce/no-literal-ui-strings"],
    ["apps/app/src/routes/inbox/index.test.tsx", "ce/no-literal-ui-strings"],
    ["packages/ui/src/tokens/index.ts", "ce/no-raw-design-values"],
  ])("leaves %s alone for %s", async (rel, ruleId) => {
    expect(await severity(rel, ruleId)).toBeUndefined();
  });

  it("ignores the design system copy, docs and build output", async () => {
    expect(await eslint.isPathIgnored(at("design/system/assets/Code/theme.js"))).toBe(true);
    expect(await eslint.isPathIgnored(at("docs/plan/example.js"))).toBe(true);
    expect(await eslint.isPathIgnored(at("apps/api/dist/index.js"))).toBe(true);
    expect(await eslint.isPathIgnored(at("apps/api/src/index.ts"))).toBe(false);
  });
});
