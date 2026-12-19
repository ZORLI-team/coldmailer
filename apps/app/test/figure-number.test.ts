// CR-139: the figure of a commitment reads numbers typed in either
// convention, so "49,90" is 49.9 and not 4990.
import { describe, expect, it } from "vitest";
import { numberOf } from "../src/components/account/figure.ts";

describe("numberOf", () => {
  it.each([
    ["49,90", 49.9],
    ["49.90", 49.9],
    ["1,000", 1000],
    ["1.000", 1000],
    ["1,234.50", 1234.5],
    ["1.234,50", 1234.5],
    ["1 234,5", 1234.5],
    ["1'000'000", 1000000],
    ["1,000,000", 1000000],
    ["12", 12],
  ])("reads %s as %d", (text, expected) => {
    expect(numberOf(text)).toBe(expected);
  });

  it("answers null for what is not a number", () => {
    expect(numberOf("")).toBeNull();
    expect(numberOf("ten")).toBeNull();
    expect(numberOf("1,2,3.4.5")).toBeNull();
  });
});
