import { describe, expect, it } from "vitest";
import { openingOf, saysPhrase, STOCK_PHRASES } from "./plain-words.ts";

describe("plain words", () => {
  it("CR-189 finds a phrase as whole words, whatever its case, spaces and marks", () => {
    expect(saysPhrase("I\u2019m  Reaching\nout, briefly.", "reaching out")).toBe(true);
    expect(saysPhrase("In today\u2019s fast-paced world", "in today's fast-paced")).toBe(true);
    expect(saysPhrase("They delved into it", "delve")).toBe(false);
    expect(saysPhrase("They delved, and we delve", "delve")).toBe(true);
    expect(saysPhrase("anything", " ")).toBe(false);
    expect(STOCK_PHRASES.every((phrase) => saysPhrase(`So ${phrase}.`, phrase))).toBe(true);
  });

  it("CR-189 compares how two emails open by their first words only", () => {
    expect(openingOf("I saw that, you hire a baker.", 4)).toBe("i saw that you");
    expect(openingOf("  Short", 4)).toBe("short");
  });
});
