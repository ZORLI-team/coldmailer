// CR-261: what a spreadsheet cell says becomes a value of its attribute's type, or nothing.
import { describe, expect, it } from "vitest";
import { valueOfCell } from "./cells.ts";

const rule = (valueType: Parameters<typeof valueOfCell>[0]["valueType"], choices = null) => ({
  valueType,
  choices,
});

describe("values from cells (CR-261)", () => {
  it("CR-261 reads numbers as people write them", () => {
    const read = (text: string) => valueOfCell(rule("number"), text);
    expect(["1200", "1,200", "1.2M", "1.1 m", "45k", "-3.5", ".5"].map(read)).toEqual([
      1200, 1200, 1_200_000, 1_100_000, 45_000, -3.5, 0.5,
    ]);
    expect(["", "k", "about 40", "11-50", "1,20", "1.2.3"].map(read)).toEqual(
      Array.from({ length: 6 }, () => null),
    );
  });

  it("CR-261 reads yes and no, a choice in any case, and a link without its https", () => {
    expect(["Yes", "y", "TRUE", "1"].map((text) => valueOfCell(rule("yes_no"), text))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(valueOfCell(rule("yes_no"), "No")).toBe(false);
    expect(valueOfCell(rule("yes_no"), "maybe")).toBeNull();
    const tier = { valueType: "choice", choices: ["Gold", "Silver"] } as const;
    expect(valueOfCell(tier, "gold")).toBe("Gold");
    expect(valueOfCell(tier, "bronze")).toBeNull();
    expect(valueOfCell(rule("link"), "blog.example/list")).toBe("https://blog.example/list");
    expect(valueOfCell(rule("link"), "http://blog.example")).toBeNull();
    expect(valueOfCell(rule("link"), "none")).toBeNull();
    expect(valueOfCell(rule("text"), "  Любые слова ")).toBe("Любые слова");
  });
});
