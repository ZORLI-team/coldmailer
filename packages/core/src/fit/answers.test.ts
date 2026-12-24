// CR-185: the fit worked out from checked answers, with no model.
import { describe, expect, it } from "vitest";
import { FIT_SCORE_MAX, FIT_SIGNAL_POINTS } from "../constants/index.ts";
import { fitFromAnswers, unknownMustHaves } from "./index.ts";

const said = (rule: string, answer: boolean | null, quote: string | null = null) => ({
  rule,
  answer,
  quote,
});
const NONE = { ruledOut: [], mustHaves: [], signals: [] };

describe("the fit from an agent's answers", () => {
  it("CR-185 anything that rules it out wins, whatever else is true", () => {
    expect(
      fitFromAnswers(
        {
          ruledOut: [said("A chain", null), said("Closed", true, "We closed in May")],
          mustHaves: [said("Books online", true)],
          signals: [said("Hiring", true)],
        },
        60,
      ),
    ).toEqual({
      status: "rejected",
      rule: "disqualifier",
      reason: "Ruled out: Closed: “We closed in May”.",
    });
  });

  it("CR-185 a must-have that is not there turns it away; one nobody knows does not", () => {
    const mustHaves = [said("Open now", null), said("Books online", false, "Call us to book")];
    expect(fitFromAnswers({ ...NONE, mustHaves }, 60)).toMatchObject({
      status: "rejected",
      rule: "must_have",
    });
    const unknown = { ...NONE, mustHaves: mustHaves.slice(0, 1) };
    expect(unknownMustHaves(unknown).map(({ rule }) => rule)).toEqual(["Open now"]);
    expect(fitFromAnswers(unknown, 60)).toMatchObject({
      status: "accepted",
      reason: expect.stringContaining("without knowing: Open now") as unknown,
    });
  });

  it("CR-185 starts at the persona's threshold, adds points for each signal, and stops at the top", () => {
    const signals = [said("Hiring", true), said("Moved", null), said("Grew", true)];
    expect(fitFromAnswers({ ...NONE, signals }, 60)).toMatchObject({
      status: "accepted",
      score: 60 + 2 * FIT_SIGNAL_POINTS,
      reason: "Nothing rules it out. Signals: Hiring; Grew.",
    });
    expect(fitFromAnswers({ ...NONE, signals }, FIT_SCORE_MAX)).toMatchObject({
      score: FIT_SCORE_MAX,
    });
  });
});
