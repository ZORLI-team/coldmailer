import { describe, expect, it } from "vitest";
import { checkFitRules, FIT_RULES, type FitCompany, type FitPersona } from "./index.ts";

const persona: FitPersona = {
  employeesMin: null,
  employeesMax: null,
  locations: [],
  disqualifiers: [],
  negatives: [],
  siteSignals: { required: ["google_ads"], excluded: ["online_booking"] },
};

const company: FitCompany = {
  employees: null,
  location: null,
  industry: null,
  teamSize: null,
  locations: [],
  text: [],
};

const seen = (present: string[], absent: string[]) => ({ present, absent, pagesChecked: 3 });

describe("fit's site signal rule", () => {
  it("CR-141 rejects a company whose pages lacked a required signal", () => {
    expect(FIT_RULES).toContain("signal");
    expect(
      checkFitRules(persona, {
        ...company,
        siteSignals: seen([], ["google_ads", "online_booking"]),
      }),
    ).toEqual({
      passed: false,
      rule: "signal",
      reason: "No Google Ads tag seen on the 3 pages read, and the persona requires it.",
    });
  });

  it("CR-141 rejects a company whose pages showed an excluded signal", () => {
    expect(
      checkFitRules(persona, {
        ...company,
        siteSignals: seen(["google_ads", "online_booking"], []),
      }),
    ).toEqual({
      passed: false,
      rule: "signal",
      reason: "Takes bookings online, which the persona rules out.",
    });
  });

  it("CR-141 passes a company that fits, one whose pages were never read, and a persona with no signal rules", () => {
    expect(
      checkFitRules(persona, { ...company, siteSignals: seen(["google_ads"], ["online_booking"]) }),
    ).toEqual({ passed: true });
    expect(checkFitRules(persona, { ...company, siteSignals: null })).toEqual({ passed: true });
    expect(checkFitRules(persona, company)).toEqual({ passed: true });
    const plain: FitPersona = { ...persona, siteSignals: { required: [], excluded: [] } };
    expect(
      checkFitRules(plain, { ...company, siteSignals: seen(["online_booking"], ["google_ads"]) }),
    ).toEqual({ passed: true });
  });

  it("CR-141 the other rules run first", () => {
    expect(
      checkFitRules(
        { ...persona, employeesMin: 20 },
        { ...company, employees: 5, siteSignals: seen([], ["google_ads"]) },
      ),
    ).toMatchObject({ rule: "size" });
  });
});
