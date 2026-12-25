// CR-185: a task's answers against its form, every problem with a code and what was expected.
import { describe, expect, it } from "vitest";
import {
  checkAnswer,
  NEXT_STEPS,
  quoteIsOn,
  STARTER_TASK_TYPES,
  TASK_OUTCOMES,
  taskFormSchema,
  taskTypeContentSchema,
  type TaskField,
} from "./index.ts";

const field = (over: Partial<TaskField> = {}): TaskField => ({
  name: "size",
  label: "Size",
  kind: "text",
  required: true,
  source: false,
  ...over,
});
const codeOf = (form: TaskField, value: unknown, more = {}) => {
  const checked = checkAnswer(form, { name: form.name, value, ...more });
  return checked.ok ? checked.answer.value : checked.problem.code;
};

describe("checking an answer", () => {
  it("CR-185 takes each kind of field in its own form", () => {
    expect(codeOf(field(), " 12 people ")).toBe("12 people");
    expect(codeOf(field({ kind: "number" }), 12)).toBe(12);
    expect(codeOf(field({ kind: "number" }), "12")).toBe("wrong_form");
    expect(codeOf(field({ kind: "yes_no" }), false)).toBe(false);
    expect(codeOf(field({ kind: "yes_no" }), "no")).toBe("wrong_form");
    expect(codeOf(field({ kind: "link" }), "https://example.com/a")).toBe("https://example.com/a");
    expect(codeOf(field({ kind: "link" }), "http://example.com")).toBe("wrong_form");
    expect(codeOf(field({ kind: "link" }), "https://me:word@example.com")).toBe("wrong_form");
    expect(codeOf(field({ kind: "choice", options: ["Shop", "Clinic"] }), "shop")).toBe("Shop");
    expect(codeOf(field({ kind: "choice", options: ["Shop"] }), "Bank")).toBe("not_in_list");
    expect(codeOf(field({ kind: "list" }), ["a", "b"])).toEqual(["a", "b"]);
    expect(codeOf(field({ kind: "list" }), [])).toBe("wrong_form");
    expect(codeOf(field({ kind: "list" }), [1])).toBe("wrong_form");
  });

  it("CR-185 fills in a table's empty cells and refuses a column it does not have", () => {
    const table = field({ kind: "table", options: ["plan", "price"] });
    expect(codeOf(table, [{ plan: "Basic", price: 9 }, { plan: "Pro" }])).toEqual([
      { plan: "Basic", price: 9 },
      { plan: "Pro", price: null },
    ]);
    expect(codeOf(table, [{ plan: "Basic", colour: "red" }])).toBe("wrong_form");
    expect(codeOf(table, "Basic")).toBe("wrong_form");
  });

  it("CR-189 takes a list or a table the ways different AI apps send them, and names a wrong column", () => {
    const table = field({ kind: "table", options: ["oven", "gas"] });
    const row = { oven: "Deck", gas: true };
    const read = [{ oven: "Deck", gas: "true" }];
    expect(codeOf(table, JSON.stringify([row]))).toEqual(read);
    expect(codeOf(table, row)).toEqual(read);
    expect(codeOf(field({ kind: "list" }), '["rye", "spelt"]')).toEqual(["rye", "spelt"]);
    expect(codeOf(table, "[not JSON")).toBe("wrong_form");
    expect(checkAnswer(table, { name: "size", value: [{ ...row, colour: "red" }] })).toMatchObject({
      problem: { expected: "Only these columns: oven, gas; leave out colour" },
    });
  });

  it("CR-189 takes an empty optional field as nothing found, and never a placeholder", () => {
    for (const empty of [null, "", " ", []])
      expect(codeOf(field({ required: false }), empty)).toBeNull();
    expect(codeOf(field(), "")).toBe("wrong_form");
    expect(codeOf(field(), "<Size>")).toBe("wrong_form");
    expect(codeOf(field({ kind: "table", options: ["a"] }), [{ a: "<a>" }])).toBe("wrong_form");
    expect(codeOf(field(), "Under <5 people> or so")).toBe("Under <5 people> or so");
  });

  it("CR-185 asks for a source where the field needs one", () => {
    const fact = field({ source: true });
    expect(codeOf(fact, "12")).toBe("source_missing");
    expect(codeOf(fact, "12", { source_url: "https://example.com" })).toBe("source_missing");
    expect(codeOf(fact, "12", { source_url: "https://example.com", quote: "12 people" })).toBe(
      "12",
    );
    expect(checkAnswer(fact, { name: "size", value: "12" }, { sourced: false }).ok).toBe(true);
  });

  it("CR-185 lets only a field that is not required be left as not found", () => {
    expect(codeOf(field(), null, { not_found: true })).toBe("missing");
    expect(codeOf(field({ required: false }), null, { not_found: true })).toBeNull();
    expect(codeOf(field(), undefined)).toBe("missing");
  });

  it("CR-185 runs the workspace's own checks and says what is wrong in numbers", () => {
    expect(codeOf(field({ maxWords: 2 }), "one two three")).toBe("too_long");
    const long = checkAnswer(field({ maxWords: 2 }), { name: "size", value: "one two three" });
    expect(long).toMatchObject({ problem: { expected: "At most 2 words; this has 3" } });
    expect(codeOf(field({ mustInclude: ["Lyon"] }), "We are in Paris")).toBe("own_check_failed");
    expect(codeOf(field({ mustNotInclude: ["free"] }), "It is FREE")).toBe("own_check_failed");
  });

  it("CR-185 finds a quote whatever its case, spaces and quotation marks", () => {
    expect(quoteIsOn("We’re a\n team  of “12”.", `we're a team of "12"`)).toBe(true);
    expect(quoteIsOn("We are 12.", "we are 40")).toBe(false);
    expect(quoteIsOn("We are 12.", "  ")).toBe(false);
  });
});

describe("forms and starter types", () => {
  it("CR-185 refuses a form with a name used twice or a choice with nothing to choose", () => {
    expect(taskFormSchema.safeParse([field(), field()]).success).toBe(false);
    expect(taskFormSchema.safeParse([field({ kind: "choice" })]).success).toBe(false);
    expect(taskFormSchema.safeParse([]).success).toBe(false);
  });

  it("CR-185 starts with types that are valid as data", () => {
    for (const { content } of STARTER_TASK_TYPES)
      expect(taskTypeContentSchema.parse(content)).toEqual(content);
  });
});

describe("what an agent is answered", () => {
  it("CR-185 has a sentence and a known next step for every code", () => {
    for (const [code, { message, next }] of Object.entries(TASK_OUTCOMES)) {
      expect(code).toMatch(/^(task|assistant)\.[a-z_]+$/);
      expect(message, code).toMatch(/^[A-Z].*\.$/);
      expect(Object.keys(NEXT_STEPS), code).toContain(next);
    }
  });
});
