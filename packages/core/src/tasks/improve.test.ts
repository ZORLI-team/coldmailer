// CR-185: a suggestion to improve a task type reads as the type's next
// version, and what cannot be used says what it should be.
import { describe, expect, it } from "vitest";
import type { TaskAnswers, TaskValue } from "./form.ts";
import { suggestedContent, wantsChange } from "./improve.ts";
import { taskTypeContentSchema } from "./kinds.ts";
import { STARTER_TASK_TYPES } from "./starters.ts";

const [starter] = STARTER_TASK_TYPES;
if (starter === undefined) throw new Error("no starter types");
const { content } = starter;

const answers = (values: Record<string, TaskValue>): TaskAnswers =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      { value, sourceUrl: null, quote: null, checked: null },
    ]),
  );
const rows = (...given: [string, string, string | number | null][]) =>
  answers({ field_changes: given.map(([field, setting, value]) => ({ field, setting, value })) });

describe("a suggestion for a task type", () => {
  it("CR-185 changes the guide and the fields it names, and nothing else", () => {
    const suggested = suggestedContent(content, {
      ...answers({ guide: "1. Keep it short. " }),
      ...rows(
        ["notes", "max_words", 40],
        ["notes", "must_not_include", "sorry, just checking"],
        ["title", "help", "Five words at most."],
        ["made_with", "add", "The tool you used."],
      ),
    });
    if (!("content" in suggested)) throw new Error(suggested.expected);
    const { guide, fields, ...rest } = suggested.content;
    expect(guide).toBe("1. Keep it short.");
    expect(fields.map(({ name }) => name)).toEqual(["link", "title", "notes", "made_with"]);
    expect(fields[2]).toMatchObject({
      maxWords: 40,
      mustNotInclude: ["sorry", "just checking"],
    });
    expect(fields[1]).toMatchObject({ help: "Five words at most.", required: true });
    expect(fields[3]).toEqual({
      name: "made_with",
      label: "Made with",
      kind: "text",
      required: false,
      source: false,
      help: "The tool you used.",
    });
    expect({ ...rest, guide: "", fields: [] }).toEqual({ ...content, guide: "", fields: [] });
    expect(taskTypeContentSchema.safeParse(suggested.content).success).toBe(true);
  });

  it.each([
    [["notes", "approval", "never"], "setting: one of help"],
    [["price", "help", "What it costs"], "field: one of link, title, notes"],
    [["notes", "max_words", "few"], "max_words: a whole number above 0"],
    [["notes", "must_include", " , "], "must_include: words in value"],
    [["notes", "add", "Again"], "add: a new name"],
  ] as const)("CR-185 refuses %j and says what it takes", (row, expected) => {
    const suggested = suggestedContent(content, rows([...row]));
    expect(suggested).toMatchObject({
      name: "field_changes",
      expected: expect.stringContaining(expected) as string,
    });
  });

  it("CR-185 is a change only when the agent says so", () => {
    expect(wantsChange(answers({ change: true }))).toBe(true);
    expect(wantsChange(answers({ change: false }))).toBe(false);
    expect(wantsChange({})).toBe(false);
  });
});
