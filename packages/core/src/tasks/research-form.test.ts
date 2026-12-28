// CR-185: the persona's rules as questions of a research form, and what their checked answers say.
import { describe, expect, it } from "vitest";
import {
  isAsked,
  researchForm,
  taskFormSchema,
  unanswered,
  verdictsOf,
  type ResearchAsks,
  type TaskAnswer,
  type TaskField,
} from "./index.ts";

const ASKS: ResearchAsks = {
  industries: ["Dentists", "Clinics"],
  disqualifiers: ["Part of a chain"],
  mustHaves: ["Takes bookings online"],
  signals: ["Opened a second place"],
};
const answer = (value: TaskAnswer["value"], checked: boolean | null = true): TaskAnswer => ({
  value,
  sourceUrl: "https://clinic.example/",
  quote: "Book your visit online",
  checked,
});
const own = (name: string): TaskField => ({
  name,
  label: name,
  kind: "text",
  required: false,
  source: false,
});

describe("the form of a research task", () => {
  it("CR-185 asks what rules out first, then what it must have, the type's fields, and signals", () => {
    const form = researchForm([own("summary"), own("must_have_1")], ASKS);
    // A field of the type never takes the place of one of the persona's questions.
    expect(form.map(({ name, label }) => [name, label])).toEqual([
      ["rules_out_1", "Rules it out: Part of a chain"],
      ["must_have_1", "Must have: Works in Dentists or Clinics"],
      ["must_have_2", "Must have: Takes bookings online"],
      ["summary", "summary"],
      ["findings", "Everything useful you found"],
      ["people_from_tools", "People your own tools found"],
      ["company_name", "Their name"],
      ["time_zone", "Their time zone"],
      ["signal_1", "Signal: Opened a second place"],
    ]);
    expect(taskFormSchema.safeParse(form).success).toBe(true);
    expect(form.filter(({ name }) => isAsked(name))).toHaveLength(4);
  });

  it("CR-185 a long rule still makes a valid question", () => {
    const form = researchForm([], { ...ASKS, disqualifiers: ["x".repeat(500)] });
    expect(taskFormSchema.safeParse(form).success).toBe(true);
  });

  it("CR-185 counts only answers whose quote was found, or that a person gave", () => {
    const { ruledOut, mustHaves, signals } = verdictsOf(ASKS, {
      rules_out_1: answer(true, false),
      must_have_1: answer(true),
      must_have_2: { value: false, sourceUrl: null, quote: null, checked: null },
    });
    expect(ruledOut).toEqual([{ rule: "Part of a chain", answer: null, quote: null }]);
    expect(mustHaves.map((each) => each.answer)).toEqual([true, false]);
    expect(signals.map((each) => each.answer)).toEqual([null]);
  });

  it("CR-185 every rule wants an answer, not found among them, until one rules it out", () => {
    expect(unanswered(ASKS, {})).toEqual(["rules_out_1", "must_have_1", "must_have_2"]);
    expect(unanswered(ASKS, { rules_out_1: answer(null) })).toEqual(["must_have_1", "must_have_2"]);
    expect(unanswered(ASKS, { rules_out_1: answer(true) })).toEqual([]);
  });
});
