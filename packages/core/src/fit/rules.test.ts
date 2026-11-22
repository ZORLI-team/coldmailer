import { describe, expect, it } from "vitest";
import { EVENT_CATALOG_VERSIONS, MAIL_EVENT_CATALOG } from "../events/catalog.ts";
import { fitStatusOf, isFitScore } from "./decide.ts";
import { FIT_EVENTS } from "./events.ts";
import { countriesOf, countriesOfAll } from "./regions.ts";
import {
  checkFitRules,
  mentions,
  staffRangeOf,
  type FitCompany,
  type FitPersona,
} from "./rules.ts";

const persona: FitPersona = {
  employeesMin: 20,
  employeesMax: 200,
  locations: ["US", "UK", "India"],
  disqualifiers: ["Fewer than 10 staff", "in-house collections team"],
  negatives: ["debt recovery"],
};

const company: FitCompany = {
  employees: null,
  location: null,
  industry: "Creative agency",
  teamSize: null,
  locations: [],
  text: ["Creative studio on monthly retainers."],
};

describe("fit hard rules", () => {
  it("AC-F038-1 rejects a company outside the persona's staff range, from the import or research's words", () => {
    expect(checkFitRules(persona, { ...company, employees: 8 })).toEqual({
      passed: false,
      rule: "size",
      reason: "8 people, fewer than the 20 wanted.",
    });
    expect(checkFitRules(persona, { ...company, teamSize: "about 1,200 people" })).toMatchObject({
      rule: "size",
      reason: "1200 people, more than the 200 wanted.",
    });
    // A range overlapping the persona's is not rejected; the import wins over research's words.
    expect(checkFitRules(persona, { ...company, teamSize: "11-50 employees" }).passed).toBe(true);
    expect(checkFitRules(persona, { ...company, employees: 60, teamSize: "5" }).passed).toBe(true);
    expect(checkFitRules(persona, { ...company, teamSize: "a small team" }).passed).toBe(true);
    expect(
      checkFitRules(
        { ...persona, employeesMin: null, employeesMax: null },
        {
          ...company,
          employees: 3,
        },
      ).passed,
    ).toBe(true);
  });

  it("AC-F038-1 rejects a company whose known places all lie outside the persona's regions", () => {
    expect(checkFitRules(persona, { ...company, location: "Berlin, Germany" })).toEqual({
      passed: false,
      rule: "region",
      reason: "Based in Berlin, Germany, outside US, UK, India.",
    });
    for (const place of ["Leeds, UK", "Austin, TX", "Pune, India", "San Francisco, CA"])
      expect(checkFitRules(persona, { ...company, location: place }).passed, place).toBe(true);
    // Places the table does not know never reject, and one known place inside is enough.
    expect(checkFitRules(persona, { ...company, locations: ["Leeds", "Austin"] }).passed).toBe(
      true,
    );
    expect(
      checkFitRules(persona, { ...company, locations: ["Paris, France", "London"] }).passed,
    ).toBe(false);
    expect(
      checkFitRules(persona, { ...company, locations: ["France", "United Kingdom"] }).passed,
    ).toBe(true);
    // A persona naming a place the table does not know gets no region rule.
    expect(
      checkFitRules({ ...persona, locations: ["Bay Area"] }, { ...company, location: "Germany" })
        .passed,
    ).toBe(true);
    expect(
      checkFitRules(
        { ...persona, locations: ["DACH"] },
        { ...company, location: "Vienna, Austria" },
      ).passed,
    ).toBe(true);
  });

  it("AC-F038-1 rejects a company that shows a disqualifier or a negative keyword, as whole words", () => {
    expect(
      checkFitRules(persona, { ...company, text: ["We offer Debt  Recovery for law firms."] }),
    ).toEqual({ passed: false, rule: "disqualifier", reason: "Mentions “debt recovery”." });
    expect(
      checkFitRules(persona, { ...company, industry: "Agency with an in-house collections team" }),
    ).toMatchObject({ rule: "disqualifier" });
    expect(checkFitRules(persona, { ...company, text: ["debt recoveryish"] }).passed).toBe(true);
    expect(checkFitRules(persona, company)).toEqual({ passed: true });
  });

  it("AC-F038-1 checks size first, then region, then disqualifiers", () => {
    expect(
      checkFitRules(persona, {
        ...company,
        employees: 5,
        location: "Germany",
        text: ["debt recovery"],
      }),
    ).toMatchObject({ rule: "size" });
    expect(
      checkFitRules(persona, { ...company, location: "Germany", text: ["debt recovery"] }),
    ).toMatchObject({ rule: "region" });
  });

  it("reads staff ranges, places and phrases", () => {
    expect(staffRangeOf(null)).toBeNull();
    expect(staffRangeOf("none listed")).toBeNull();
    expect(staffRangeOf("50 to 11")).toEqual({ low: 50, high: 50 });
    expect(staffRangeOf("10–20")).toEqual({ low: 10, high: 20 });
    expect([...countriesOf("Leeds, England / Austin (TX)")].sort()).toEqual(["GB", "US"]);
    expect(countriesOf("Leeds").size).toBe(0);
    expect([...countriesOf("Benelux")].sort()).toEqual(["BE", "LU", "NL"]);
    expect(countriesOfAll(["US", "Somewhere"])).toBeNull();
    expect(countriesOfAll([])?.size).toBe(0);
    expect(mentions("Retainers, billing.", "billing")).toBe(true);
    expect(mentions("anything", "  ")).toBe(false);
    expect(mentions("Costs (approx.) vary", "(approx.)")).toBe(true);
  });
});

describe("fit decisions and the event", () => {
  it("AC-F038-2 accepts at or above the persona's threshold and rejects below it", () => {
    expect(fitStatusOf(60, 60)).toBe("accepted");
    expect(fitStatusOf(59, 60)).toBe("rejected");
    expect(isFitScore(100)).toBe(true);
    expect(isFitScore(101)).toBe(false);
    expect(isFitScore(4.5)).toBe(false);
  });

  it("CL-EVENT-01 registers company.scored v1 on the research topic", () => {
    expect(MAIL_EVENT_CATALOG.companyScored).toBe(FIT_EVENTS.companyScored);
    expect(FIT_EVENTS.companyScored.topic).toBe("research");
    expect(EVENT_CATALOG_VERSIONS).toBeDefined();
  });
});
