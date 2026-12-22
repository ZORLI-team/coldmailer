// @ts-check
/**
 * Every colour a person sees comes from the central place (CR-120): the
 * design tokens (design/system/tokens.json, generated into @ce/ui). This
 * walks the shipped sources and fails on a colour literal. The product's name
 * has the same check in brand-names.test.js.
 */
import { describe, expect, it } from "vitest";
import { hasRawValue } from "../eslint/rules/no-raw-design-values.js";
import { offending, SHIPPED } from "./shipped-sources.js";

describe("CR-120 one central place for colours", () => {
  it("finds the shipped sources", () => {
    expect(SHIPPED.length).toBeGreaterThan(300);
    expect(SHIPPED).toContain("apps/api/src/http/routes/unsubscribe/page.ts");
    expect(SHIPPED).not.toContain("packages/ui/src/tokens/values.gen.ts");
  });

  it("CR-120 no colour literal outside the generated tokens", () => {
    expect(SHIPPED.flatMap((file) => offending(file, hasRawValue))).toEqual([]);
  });

  it("CR-120 the check catches what it is for", () => {
    expect(hasRawValue("color: #2350c8;")).toBe(true);
    expect(hasRawValue("background: rgba(24, 33, 43, 0.45);")).toBe(true);
    expect(hasRawValue("color: var(--accent);")).toBe(false);
  });
});
