import { describe, expect, it } from "vitest";
import { aimLines, GOAL_WORDS, goalOf, OFFER_GOALS, PLAIN_AIM } from "./index.ts";

describe("what an offer is for (CR-254)", () => {
  it("CR-254 an offer from before goals sells, and says nothing new to an agent", () => {
    expect(goalOf(null)).toBe("sell");
    expect(goalOf("partner")).toBe("partner");
    expect(aimLines(PLAIN_AIM)).toEqual([]);
  });

  it("CR-254 every other goal says that it is no sale", () => {
    for (const goal of OFFER_GOALS.filter((each) => each !== "sell"))
      expect(GOAL_WORDS[goal].want).toContain("not a sale");
  });

  it("CR-254 the ask and what is not offered are said for a sale too", () => {
    expect(aimLines({ goal: "sell", ask: "Book a call.", notOffered: ["Phone support"] })).toEqual([
      "What we ask them to do: Book a call.",
      "What we do not offer or agree to. Never offer, promise or hint at any of it:",
      "- Phone support",
    ]);
  });
});
