// T-052: how marks and rejections become proposed persona changes
// (AC-F041-2), and how one is applied to a persona's content. Pure code; no
// model is asked.
import { FIT_SCORE_MAX, PERSONA_PROPOSAL_MIN_SIGNALS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { CONTENT } from "../personas/fixtures/personas.ts";
import { applyChange, factsOf } from "./proposals/apply.ts";
import { proposeChanges, type MarkedCompany, type Rejection } from "./proposals/propose.ts";

const persona = factsOf(CONTENT);

function marked(overrides: Partial<MarkedCompany> = {}): MarkedCompany {
  return {
    mark: "fit",
    industry: "Marketing agency",
    employees: 60,
    location: "US",
    text: "Marketing agency\nRetainer agency of about 60 people.",
    fit: { status: "accepted", source: "model", score: 80, rule: null },
    ...overrides,
  };
}

const keys = (marks: MarkedCompany[], rejections: Rejection[] = []) =>
  proposeChanges(persona, { marks, rejections }).map((each) => each.key);

describe("proposed persona changes", () => {
  it("AC-F041-2 a not-fit company scoring let in raises the threshold above it, unless a fit company would fall below", () => {
    expect(
      keys([
        marked({
          mark: "not_fit",
          fit: { status: "accepted", source: "model", score: 70, rule: null },
        }),
      ]),
    ).toEqual(["raise_threshold:71"]);
    expect(
      keys([
        marked({
          mark: "not_fit",
          fit: { status: "accepted", source: "model", score: 70, rule: null },
        }),
        marked({ fit: { status: "accepted", source: "model", score: 65, rule: null } }),
      ]),
    ).toEqual([]);
    expect(
      keys([
        marked({
          mark: "not_fit",
          fit: { status: "accepted", source: "model", score: FIT_SCORE_MAX, rule: null },
        }),
      ]),
    ).toEqual([]);
  });

  it("AC-F041-2 a fit company the score turned away lowers the threshold to it, unless a not-fit company would get in", () => {
    const keptOut = marked({ fit: { status: "rejected", source: "model", score: 52, rule: null } });
    expect(keys([keptOut])).toEqual(["lower_threshold:52"]);
    expect(
      keys([
        keptOut,
        marked({
          mark: "not_fit",
          fit: { status: "rejected", source: "model", score: 55, rule: null },
        }),
      ]),
    ).toEqual([]);
  });

  it("AC-F041-2 a fit company a hard rule turned away widens the size, adds the place or drops the disqualifier", () => {
    const rule = (name: "size" | "region" | "disqualifier") => ({
      status: "rejected" as const,
      source: "rules" as const,
      score: null,
      rule: name,
    });
    expect(keys([marked({ employees: 12, fit: rule("size") })])).toEqual(["widen_size_min:12"]);
    expect(keys([marked({ employees: 450, fit: rule("size") })])).toEqual(["widen_size_max:450"]);
    expect(keys([marked({ location: "Canada", fit: rule("region") })])).toEqual([
      "add_location:canada",
    ]);
    expect(
      keys([
        marked({
          text: "Agency that also does debt recovery for clients",
          fit: rule("disqualifier"),
        }),
      ]),
    ).toEqual(["remove_disqualifier:debt recovery"]);
    // A not-fit mark agrees with the rule: nothing to change.
    expect(keys([marked({ mark: "not_fit", location: "Canada", fit: rule("region") })])).toEqual(
      [],
    );
  });

  it("AC-F041-2 an industry among enough not-fit marks and not-a-fit rejections, and no fit mark, becomes a negative keyword", () => {
    const against = Array.from({ length: PERSONA_PROPOSAL_MIN_SIGNALS - 1 }, () =>
      marked({ mark: "not_fit", industry: "Debt collection", fit: null }),
    );
    expect(keys(against)).toEqual([]);
    const rejection: Rejection = { reason: "not_a_fit", title: null, industry: "debt collection" };
    expect(proposeChanges(persona, { marks: against, rejections: [rejection] })).toEqual([
      {
        key: "add_negative:debt collection",
        change: { kind: "add_negative", value: "Debt collection" },
        signals: PERSONA_PROPOSAL_MIN_SIGNALS,
      },
    ]);
    expect(keys([...against, marked({ industry: "Debt Collection" })], [rejection])).toEqual([]);
  });

  it("AC-F041-2 a persona title behind enough wrong-person rejections is proposed for removal", () => {
    const wrong = (title: string): Rejection => ({ reason: "wrong_person", title, industry: null });
    expect(keys([], [wrong("Senior Finance Manager")])).toEqual([]);
    expect(keys([], [wrong("Senior Finance Manager"), wrong("Finance Manager, EMEA")])).toEqual([
      "remove_title:finance manager",
    ]);
    expect(
      keys(
        [],
        [wrong("Founder"), { reason: "already_customer", title: "Founder", industry: null }],
      ),
    ).toEqual([]);
  });

  it("AC-F041-2 applying a change edits only that part; one the persona already has changes nothing", () => {
    const raised = applyChange(CONTENT, { kind: "raise_threshold", value: 71 });
    expect(raised).toEqual({ ...CONTENT, research: { ...CONTENT.research, fitThreshold: 71 } });
    expect(applyChange(CONTENT, { kind: "add_negative", value: "debt recovery" })).toBeNull();
    expect(
      applyChange(CONTENT, { kind: "add_negative", value: "Debt collection" })?.negatives.values,
    ).toEqual(["debt recovery", "Debt collection"]);
    expect(applyChange(CONTENT, { kind: "remove_title", value: "founder" })?.titles.values).toEqual(
      ["Head of Finance", "Finance Manager", "Operations Director"],
    );
    expect(
      applyChange(CONTENT, { kind: "remove_disqualifier", value: "Fewer than 10 staff" })
        ?.disqualifiers.values,
    ).toEqual([]);
    expect(
      applyChange(CONTENT, { kind: "add_location", value: "Canada" })?.companies.locations,
    ).toEqual(["US", "UK", "India", "Canada"]);
    expect(
      applyChange(CONTENT, { kind: "widen_size_min", value: 12 })?.companies.employeesMin,
    ).toBe(12);
    expect(applyChange(CONTENT, { kind: "widen_size_max", value: 200 })).toBeNull();
  });
});
