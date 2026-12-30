// CR-262: the form of a first email keeps its words for a sale, takes others
// for any other aim, and never changes words a workspace wrote itself.
import { describe, expect, it } from "vitest";
import { FIRST_EMAIL_REASONS, FIRST_EMAIL_TASK_TYPES, firstEmailForm } from "./first-email.ts";

const fields = FIRST_EMAIL_TASK_TYPES[0]?.content.fields ?? [];
const helpOf = (form: ReturnType<typeof firstEmailForm>, name: string) =>
  form.find((field) => field.name === name)?.help ?? "";

describe("the form of a first email", () => {
  it("CR-262 is the type's own for a sale", () => {
    const form = firstEmailForm(fields);
    expect(form.slice(-fields.length)).toEqual(fields);
    for (const meaning of Object.values(FIRST_EMAIL_REASONS))
      expect(helpOf(form, "reason")).toContain(meaning);
    expect(helpOf(form, "reason")).toContain("The prospect does not see it.");
  });

  it("CR-262 names no problem and no customer for another aim, with the same keys", () => {
    const form = firstEmailForm(fields, false);
    expect(form.map(({ name }) => name)).toEqual(firstEmailForm(fields).map(({ name }) => name));
    expect(form.find(({ name }) => name === "reason")?.options).toEqual(
      Object.keys(FIRST_EMAIL_REASONS),
    );
    expect(helpOf(form, "reason")).not.toMatch(/problem|other customers|prospect/);
    for (const name of ["use_case", "pain", "bridge"])
      expect(helpOf(form, name)).not.toMatch(/problem|the offer/);
  });

  it("CR-262 keeps the words a workspace gave a field", () => {
    const own = fields.map((field) =>
      field.name === "pain" ? { ...field, label: "Our angle", help: "Why them." } : field,
    );
    expect(helpOf(firstEmailForm(own, false), "pain")).toBe("Why them.");
  });
});
