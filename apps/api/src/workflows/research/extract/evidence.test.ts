// T-048: a quote counts only when it appears in the stored page (AC-F037-3).
import { describe, expect, it } from "vitest";
import { appearsIn, snippetOf } from "./evidence.ts";

const PAGE =
  "Careers\nNow hiring: Billing Coordinator.\nWe run monthly   retainers for 120+ brands.";

describe("evidence", () => {
  it("AC-F037-3 a quote counts only when it appears word for word in its stored page", () => {
    expect(appearsIn(snippetOf("“Now hiring: Billing Coordinator.”"), PAGE)).toBe(true);
    expect(appearsIn("Now hiring: Billing Coordinators", PAGE)).toBe(false);
    expect(appearsIn("now hiring: billing coordinator.", PAGE)).toBe(false);
    expect(appearsIn("", PAGE)).toBe(false);
  });

  it("AC-F037-3 folds whitespace", () => {
    expect(snippetOf("  monthly\n retainers ")).toBe("monthly retainers");
    expect(appearsIn("monthly retainers", PAGE)).toBe(true);
  });
});
