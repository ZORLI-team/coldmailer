// CR-139: prices written with the symbol after the amount, and bare domains
// with no path, are read by the draft checks and the account readers;
// questions commit to nothing; a figure and a promise in one sentence are both kept.
import { describe, expect, it } from "vitest";
import { commitmentsIn, pricesIn } from "../../accounts/parse.ts";
import { linksOf, namesPrice, priceFiguresOf } from "./text.ts";

describe("reading prices, links and promises", () => {
  it("CR-139 reads a price written with the symbol after the amount", () => {
    expect(namesPrice("It is 49 € a month.")).toBe(true);
    expect(pricesIn("It is 49 € per month.")).toEqual([
      { type: "price", currency: "EUR", amount: 49, period: "month" },
    ]);
    // Never the cents alone of a decimal comma.
    expect(pricesIn("It is 49,90 € per month.")).toEqual([]);
    expect(priceFiguresOf("Teams of 12 pay $49.50 or 40 EUR.")).toEqual(["49.50", "40"]);
  });

  it("CR-139 reads a bare domain as a link, but not a file name", () => {
    expect(linksOf("Have a look at acme.io when you can.")).toEqual(["acme.io"]);
    expect(linksOf("I attached report.pdf and sam@acme.io.")).toEqual([]);
  });

  it("CR-139 a question commits to nothing; a figure with a promise keeps both", () => {
    expect(commitmentsIn("Would $49 per user work for you?")).toEqual([]);
    const found = commitmentsIn("We'll waive the setup fee and it is $49 per user.");
    expect(found.map((each) => each.kind)).toEqual(["price", "promise"]);
  });
});
