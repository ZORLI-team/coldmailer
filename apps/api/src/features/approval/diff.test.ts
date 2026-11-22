// T-036: the edited-versus-drafted difference stored with every sent reply (AC-F030-3).
import { describe, expect, it } from "vitest";
import { isEdited, wordDiff } from "./diff.ts";

describe("wordDiff", () => {
  it("AC-F030-3 keeps, removes and adds words in order", () => {
    const parts = wordDiff("Would a short call work?", "Could a 15-minute call work?");
    expect(parts).toEqual([
      { op: "removed", text: "Would " },
      { op: "added", text: "Could " },
      { op: "same", text: "a " },
      { op: "removed", text: "short " },
      { op: "added", text: "15-minute " },
      { op: "same", text: "call work?" },
    ]);
    expect(isEdited(parts)).toBe(true);
  });

  it("AC-F030-3 an unchanged text is one kept run; spacing alone is not an edit", () => {
    expect(wordDiff("Hi Priya,\n\nThanks.", "Hi Priya,\n\nThanks.")).toEqual([
      { op: "same", text: "Hi Priya,\n\nThanks." },
    ]);
    expect(isEdited(wordDiff("Hi  Priya", "Hi Priya"))).toBe(false);
  });

  it("AC-F030-3 a text written from nothing is all added", () => {
    expect(wordDiff("", "Thanks, Priya.")).toEqual([{ op: "added", text: "Thanks, Priya." }]);
    expect(wordDiff("Thanks.", "")).toEqual([{ op: "removed", text: "Thanks." }]);
  });
});
