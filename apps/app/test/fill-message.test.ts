// CR-139: plural words in messages ({name|one|other}).
import { describe, expect, it } from "vitest";
import { fillMessage } from "../src/messages/fill.ts";

describe("fillMessage", () => {
  it("picks the singular word for 1 and the plural word otherwise", () => {
    const template = "Import {count} {count|company|companies}";
    expect(fillMessage(template, { count: 1 })).toBe("Import 1 company");
    expect(fillMessage(template, { count: 0 })).toBe("Import 0 companies");
    expect(fillMessage(template, { count: 3 })).toBe("Import 3 companies");
  });

  it("leaves a plural placeholder alone when its value is not a number", () => {
    expect(fillMessage("{n|one|many}", {})).toBe("{n|one|many}");
    expect(fillMessage("{n|one|many}", { n: "x" })).toBe("{n|one|many}");
  });

  it("still fills plain placeholders and the brand's values", () => {
    expect(fillMessage("{a} and {b}", { a: 1, b: "two" })).toBe("1 and two");
  });
});
