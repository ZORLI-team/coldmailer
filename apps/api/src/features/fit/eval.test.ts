// T-049: the fit evaluation (CL-AI-05) runs in `pnpm verify` on the
// synthetic set only (data/eval/synthetic/fit/; CR-052, CR-054): each
// labelled company goes through fit scoring itself (the hard rules, the
// versioned prompt, the runner's validation, the persona's threshold), with
// a deterministic stand-in for the model behind the Workers AI adapter. The
// floor guards what fit scoring hands over and how it reads the answer, not
// a real model: `pnpm eval:real` scores the owner's set with the real one.
import { FIT_EVAL_ACCURACY_MIN, FIT_EVAL_MIN_PER_KIND } from "@ce/core/constants";
import { FIT_RULES } from "@ce/core/fit";
import { modelProviders, WORKERS_AI_SMALL } from "@ce/adapters/models";
import { describe, expect, it } from "vitest";
import { evaluateFitSet } from "./eval/fit.ts";
import { providerRunner } from "./eval/runner.ts";
import { fitSetProblems, parseFitCases, parsePersonas, scoreFitSet } from "./eval/set.ts";
import { standInBinding } from "./fixtures/stand-in.ts";

const SYNTHETIC = import.meta.glob<string>("../../../../../data/eval/synthetic/fit/*", {
  query: "?raw",
  import: "default",
  eager: true,
});

function syntheticSet() {
  const entries = Object.entries(SYNTHETIC);
  const personas = entries.find(([file]) => file.endsWith("/personas.json"));
  if (personas === undefined) throw new Error("the synthetic set needs personas.json");
  return {
    personas: parsePersonas(personas[1], personas[0]),
    cases: entries
      .filter(([file]) => file.endsWith(".jsonl"))
      .flatMap(([file, text]) => parseFitCases(text, file)),
  };
}

function standInRunner() {
  const binding = standInBinding();
  const provider = modelProviders.create("workers-ai", {
    model: WORKERS_AI_SMALL,
    key: null,
    fetch: () => Promise.reject(new Error("no network in the evaluation")),
    gateway: null,
    binding,
  });
  return { runner: providerRunner(provider), calls: () => binding.calls.count };
}

describe("the fit evaluation", () => {
  it("CL-AI-05 AC-F038-1 AC-F038-2 the synthetic set reaches FIT_EVAL_ACCURACY_MIN through fit scoring", async () => {
    const { cases, personas } = syntheticSet();
    expect(fitSetProblems(cases, personas)).toEqual([]);
    expect(cases.every((item) => item.synthetic === true)).toBe(true);
    for (const rule of FIT_RULES)
      expect(cases.filter((item) => item.expect.rule === rule).length, rule).toBeGreaterThanOrEqual(
        FIT_EVAL_MIN_PER_KIND,
      );

    const { runner, calls } = standInRunner();
    const outcomes = await evaluateFitSet(runner, calls, cases, personas);
    const score = scoreFitSet(cases, personas, outcomes);
    expect(score.total).toBe(cases.length);
    expect(score.passed, JSON.stringify({ accuracy: score.accuracy, misses: score.misses })).toBe(
      true,
    );
    expect(score.accuracy).toBeGreaterThanOrEqual(FIT_EVAL_ACCURACY_MIN);
    expect(score.rules.correct).toBe(score.rules.total);
    // AC-F038-1: no company a hard rule turned away reached the model.
    for (const outcome of outcomes)
      if (outcome.rule !== null) expect(outcome.modelCalls, outcome.id).toBe(0);
      else expect(outcome.modelCalls, outcome.id).toBe(1);
  });

  it("CL-AI-05 scores accept, reject and rule, and refuses a set that is too small or one-sided", () => {
    const { cases, personas } = syntheticSet();
    const [fits, misses] = [
      cases.find((item) => item.expect.fit),
      cases.find((item) => item.expect.rule === "size"),
    ];
    if (fits === undefined || misses === undefined) throw new Error("the set needs both kinds");
    const score = scoreFitSet([fits, misses], personas, [
      { id: fits.id, status: "accepted", rule: null, score: 80, modelCalls: 1 },
      { id: misses.id, status: "rejected", rule: "region", score: null, modelCalls: 0 },
    ]);
    expect(score).toMatchObject({
      total: 2,
      correct: 1,
      accuracy: 0.5,
      rules: { total: 1, correct: 0 },
      misses: [{ id: misses.id, expected: "rejected (size)", got: "rejected (region)" }],
      passed: false,
    });
    expect(fitSetProblems([fits], personas)).toEqual([
      "1 companies, fewer than 40",
      "fitting: 1 companies, fewer than 5",
      "not fitting: 0 companies, fewer than 5",
    ]);
    expect(fitSetProblems([fits, { ...fits, persona: "nobody" }], {})).toEqual(
      expect.arrayContaining(["unknown personas: agency-finance, nobody", "ids are not unique"]),
    );
    expect(scoreFitSet([fits], personas, []).misses).toEqual([
      { id: fits.id, expected: "accepted", got: "nothing" },
    ]);
  });
});
