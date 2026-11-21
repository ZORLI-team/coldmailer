import { describe, expect, it } from "vitest";
import { AppError } from "../errors/index.ts";
import { parseTemplate, renderTemplate, slotsOf, TEMPLATE_ERRORS } from "./index.ts";

const TEMPLATE = {
  subject: "{{company}} and {{ai:topic}}",
  body: "Hi {{first_name}},\n\n{{ai:opener}}\n\n{{ai:ps?}}Best,\n{{sender_name?}}",
};

function errorOf(run: () => unknown): AppError {
  try {
    run();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("expected an AppError");
}

describe("template rendering", () => {
  it("AC-F024-2 renders data and AI slots from their values", () => {
    const rendered = renderTemplate(TEMPLATE, {
      data: { company: "Northwind", first_name: "Priya", sender_name: "Sam" },
      ai: { topic: "late invoices", opener: "Saw your post on supplier payments.", ps: "PS. " },
    });
    expect(rendered).toEqual({
      subject: "Northwind and late invoices",
      text: "Hi Priya,\n\nSaw your post on supplier payments.\n\nPS. Best,\nSam",
    });
  });

  it("AC-F024-2 fails when a required slot is empty, naming every empty slot", () => {
    const error = errorOf(() =>
      renderTemplate(TEMPLATE, {
        data: { company: "Northwind", first_name: "  " },
        ai: { topic: "late invoices", opener: null },
      }),
    );
    expect(error.code).toBe(TEMPLATE_ERRORS.slotEmpty.code);
    expect(error.details).toEqual({ slots: ["first_name", "ai:opener"] });
  });

  it("AC-F024-2 an optional slot without a value renders as nothing", () => {
    const rendered = renderTemplate(
      { subject: "Hello{{suffix?}}", body: "{{greeting?}}Hi {{first_name}}" },
      { data: { first_name: "Priya" } },
    );
    expect(rendered).toEqual({ subject: "Hello", text: "Hi Priya" });
  });

  it("AC-F024-2 the subject stays on one line whatever its values hold", () => {
    const rendered = renderTemplate(
      { subject: "About {{company}}", body: "Hi" },
      { data: { company: "North\r\nwind" } },
    );
    expect(rendered.subject).toBe("About North wind");
  });

  it("T-030 a malformed slot makes the template invalid, saying where", () => {
    for (const body of ["Hi {{first name}}", "Hi {{first_name", "Hi {{AI:x}}", "{{}}"]) {
      const error = errorOf(() => parseTemplate(body));
      expect(error.code).toBe(TEMPLATE_ERRORS.invalid.code);
      expect(error.details).toMatchObject({ field: "body" });
    }
    expect(parseTemplate("no slots here")).toEqual([{ type: "text", text: "no slots here" }]);
  });

  it("T-030 lists a template's slots once each; required anywhere means required", () => {
    expect(slotsOf("{{company?}} {{ai:opener}}", "{{company}} {{first_name?}}")).toEqual([
      { kind: "data", name: "company", required: true },
      { kind: "ai", name: "opener", required: true },
      { kind: "data", name: "first_name", required: false },
    ]);
  });
});
