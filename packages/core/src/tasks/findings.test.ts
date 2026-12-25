// CR-189: the facts research collects: what a row must say, and what is made of it.
import { describe, expect, it } from "vitest";
import { endOfDate, findingOf, findingsIn } from "./findings.ts";

const row = (over: Record<string, string | null> = {}) => ({
  fact: "They open a second shop",
  topic: "what_changed",
  status: "seen",
  date: "2026-03",
  page: "https://example.com/news",
  quote: "Our second shop opens in March",
  ...over,
});
const answer = (value: ReturnType<typeof row>[]) => ({
  findings: { value, sourceUrl: null, quote: null, checked: null },
});

describe("a fact research collected", () => {
  it("CR-189 is taken with its page, words and date", () => {
    expect(findingOf(row())).toEqual({
      fact: "They open a second shop",
      topic: "what_changed",
      seen: true,
      date: "2026-03",
      page: "https://example.com/news",
      quote: "Our second shop opens in March",
      checked: null,
    });
  });

  it.each([
    [{ fact: " " }, "fact"],
    [{ topic: "gossip" }, "topic"],
    [{ status: "maybe" }, "status"],
    [{ date: "March 2026" }, "date"],
    [{ date: "2026-02-30" }, "date"],
    [{ page: "http://example.com" }, "page"],
    [{ quote: null }, "page and quote"],
    [{ quote: "x".repeat(301) }, "quote"],
  ])("CR-189 says what is wrong with %o", (over, part) => {
    const said = findingOf(row(over));
    expect(typeof said === "string" ? said.split(":")[0] : said).toBe(part);
  });

  it("CR-189 a guess needs no page, and the most useful topics come first", () => {
    const guess = row({ status: "guessed", topic: "other", page: null, quote: null });
    const words = row({ topic: "own_words" });
    const found = findingsIn(answer([guess, row(), row({ topic: "gossip" }), words]));
    expect(found.map(({ topic, seen }) => [topic, seen])).toEqual([
      ["own_words", true],
      ["what_changed", true],
      ["other", false],
    ]);
  });

  it("CR-189 a date lasts to the end of its day, month or year", () => {
    const iso = (date: string) => new Date(endOfDate(date) ?? 0).toISOString().slice(0, 10);
    expect([iso("2026-03-14"), iso("2026-02"), iso("2026")]).toEqual([
      "2026-03-14",
      "2026-02-28",
      "2026-12-31",
    ]);
  });
});
