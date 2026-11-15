// @ts-check
import { describe, expect, it } from "vitest";
import plugin from "../eslint/plugin.js";
import { hasRawValue } from "../eslint/rules/no-raw-design-values.js";
import { at, ruleTester } from "./helpers.js";

/**
 * @param {string} name
 * @returns {import("eslint").Rule.RuleModule}
 */
function ruleNamed(name) {
  const rule = plugin.rules?.[name];
  if (!rule || typeof rule === "function") throw new Error(`no rule ${name}`);
  return rule;
}

const file = at("apps/app/src/routes/inbox/components/thread-row.tsx");
const tester = ruleTester();

describe("CL-UI-01 no-raw-design-values", () => {
  it("finds raw colours and arbitrary values", () => {
    expect(hasRawValue("text-[#1f2937]")).toBe(true);
    expect(hasRawValue("w-[13px] p-2")).toBe(true);
    expect(hasRawValue("#fff")).toBe(true);
    expect(hasRawValue("rgb(0 0 0 / 50%)")).toBe(true);
    expect(hasRawValue("bg-[var(--surface-raised)]")).toBe(false);
    expect(hasRawValue("data-[state=open]:bg-accent")).toBe(false);
    expect(hasRawValue("[&>svg]:size-4 text-muted-foreground")).toBe(false);
    expect(hasRawValue("/inbox#thread")).toBe(false);
  });

  tester.run("no-raw-design-values", ruleNamed("no-raw-design-values"), {
    valid: [
      { code: 'const c = <div className="bg-primary text-sm" />;', filename: file },
      { code: 'const c = <div style={{ color: "var(--ink)" }} />;', filename: file },
      { code: 'import styles from "./thread-row.css";', filename: file },
    ],
    invalid: [
      {
        code: 'const c = <div className="text-[#1f2937]" />;',
        filename: file,
        errors: [{ messageId: "raw" }],
      },
      {
        code: "const c = <div className={`w-[13px] ${x}`} />;",
        filename: file,
        errors: [{ messageId: "raw" }],
      },
      {
        code: "const c = <div style={{ fontSize: 14 }} />;",
        filename: file,
        errors: [{ messageId: "style" }],
      },
      { code: 'const accent = "#ff6600";', filename: file, errors: [{ messageId: "raw" }] },
    ],
  });
});

describe("CL-UI-07 no-literal-ui-strings", () => {
  tester.run("no-literal-ui-strings", ruleNamed("no-literal-ui-strings"), {
    valid: [
      { code: 'const c = <p>{t("inbox.empty")}</p>;', filename: file },
      { code: "const c = <p> · {count}</p>;", filename: file },
      { code: 'const c = <input type="email" name="email" />;', filename: file },
      { code: 'const c = <img alt={t("logo.alt")} />;', filename: file },
    ],
    invalid: [
      {
        code: "const c = <p>No replies yet</p>;",
        filename: file,
        errors: [{ messageId: "literal" }],
      },
      {
        code: 'const c = <p>{"No replies yet"}</p>;',
        filename: file,
        errors: [{ messageId: "literal" }],
      },
      {
        code: 'const c = <button aria-label="Close" />;',
        filename: file,
        errors: [{ messageId: "literal" }],
      },
      {
        code: 'const c = <input placeholder={"Search"} />;',
        filename: file,
        errors: [{ messageId: "literal" }],
      },
    ],
  });
});
