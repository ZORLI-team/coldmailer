import { describe, expect, it } from "vitest";
import { RESEARCH_ANSWERS_SHOWN_MAX } from "../constants/index.ts";
import {
  aimLines,
  answerLines,
  GOAL_WORDS,
  goalOf,
  OFFER_GOALS,
  PLAIN_AIM,
  priceWords,
} from "./index.ts";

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

  it("CR-254 a price that is not published is not told, only that it is not", () => {
    expect(priceWords("From 40 a month", true)).toBe("From 40 a month");
    expect(priceWords("From 40 a month", false)).not.toContain("40");
    expect(priceWords(null, false)).toBeNull();
  });

  it("CR-254 answers are one line each, and past the most shown it says where the rest are", () => {
    const answers = Array.from({ length: RESEARCH_ANSWERS_SHOWN_MAX + 1 }, () => ({
      question: "Does it\n# work?",
      answer: "Yes.",
    }));
    expect(answerLines(answers.slice(1))).toHaveLength(RESEARCH_ANSWERS_SHOWN_MAX);
    const lines = answerLines(answers);
    expect(lines[0]).toBe("- Does it # work? Yes.");
    expect(lines.at(-1)).toContain("`get_offer`");
  });
});
