// T-045: the persona agent's `update_draft` tool (AC-F034-3): the model's
// changes, checked against the personas API's limits (CL-AI-03), laid over
// the draft; the offer stays the person's.
import { PERSONA_LIST_ITEMS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { BLANK, CONTENT, NO_CHANGES } from "../fixtures/agent.ts";
import { builderDraftSchema } from "../model.ts";
import { afterPagesAnswerSchema, applyChanges, draftChangesSchema } from "./update-draft.ts";

const draft = builderDraftSchema.parse({ ...BLANK, offerId: null });

describe("the update_draft tool", () => {
  it("AC-F034-3 lays the changed parts over the draft, each with its why note, and names them", () => {
    const { draft: next, changed } = applyChanges(draft, {
      ...NO_CHANGES,
      seniority: { values: ["manager", "founder", "head"], why: "" },
      research: {
        pages: ["Careers page", "Careers page"],
        max_pages: 4,
        fit_threshold: 70,
        why: "Job ads show hiring.",
      },
      companies: {
        industries: ["Agencies"],
        employees_min: 10,
        employees_max: null,
        locations: [],
        why: null,
      },
      pains: { values: [], why: null },
    });
    expect(changed).toEqual(["seniority", "companies", "research"]);
    expect(next.seniority).toEqual({ values: ["founder", "head", "manager"], why: null });
    expect(next.research).toEqual({
      pages: ["Careers page"],
      maxPages: 4,
      fitThreshold: 70,
      why: "Job ads show hiring.",
    });
    expect(next.companies).toMatchObject({ employeesMin: 10, employeesMax: null });
    expect(next.offerId).toBeNull();
  });

  it("AC-F034-3 changes nothing when the model leaves every part as it is", () => {
    const content = builderDraftSchema.parse(CONTENT);
    expect(applyChanges(content, NO_CHANGES)).toEqual({ draft: content, changed: [] });
  });

  it("CL-AI-03 an answer outside the persona's limits is not a valid answer", () => {
    const tooMany = Array.from(
      { length: PERSONA_LIST_ITEMS_MAX + 1 },
      (_, index) => `T${String(index)}`,
    );
    const invalid = [
      { ...NO_CHANGES, titles: { values: tooMany, why: null } },
      { ...NO_CHANGES, seniority: { values: ["intern"], why: null } },
      {
        ...NO_CHANGES,
        companies: {
          industries: [],
          employees_min: 50,
          employees_max: 10,
          locations: [],
          why: null,
        },
      },
      { ...NO_CHANGES, research: { pages: [], max_pages: 0, fit_threshold: 50, why: null } },
    ];
    for (const changes of invalid)
      expect(draftChangesSchema.safeParse(changes).success).toBe(false);
    expect(afterPagesAnswerSchema.safeParse({ reply: "", changes: NO_CHANGES }).success).toBe(
      false,
    );
  });
});
