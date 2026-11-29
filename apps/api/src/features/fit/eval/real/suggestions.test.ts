// CR-133: `pnpm eval:real` scores suggested commitments: each sent message
// goes through the rules, the model with `accounts.commitments.suggest.v1`
// and the narrowing, as in the Worker. Here it runs on the synthetic set with
// a fake Workers AI binding that answers from a script: no model, no real
// host and no token is reached. The cases' own scripted answers are ignored.
import { WORKERS_AI_SMALL } from "@ce/adapters/models";
import { describe, expect, it } from "vitest";
import { SUGGEST_SYSTEM } from "../../../accounts/prompts/suggest-v1.ts";
import { parseRealSuggestCases } from "../../../accounts/suggest-eval.ts";
import { reportText } from "./report.ts";
import { REAL_PARTS, runRealEvaluation, type SetFile } from "./run.ts";

const FILES = import.meta.glob<string>(
  "../../../../../../../data/eval/synthetic/accounts/*.jsonl",
  { query: "?raw", import: "default", eager: true },
);
const SUGGESTIONS: SetFile[] = Object.entries(FILES).map(([file, text]) => ({ file, text }));
const CASES = SUGGESTIONS.flatMap((each) => parseRealSuggestCases(each.text, each.file));

interface Message {
  role: string;
  content: string;
}

type Answer = { commitments: readonly Record<string, unknown>[] } | null;

/** A binding answering the suggestion prompt from a script, one answer per call (then each case's own expected answer); null answers what is not JSON. */
function scriptedBinding(script: readonly Answer[]) {
  const asked: { model: string; system: string }[] = [];
  return {
    asked,
    binding: {
      run(model: string, inputs: Readonly<Record<string, unknown>>) {
        const messages = inputs["messages"] as Message[];
        asked.push({ model, system: messages[0]?.content ?? "" });
        const answer: Answer =
          asked.length <= script.length ? (script[asked.length - 1] ?? null) : { commitments: [] };
        return Promise.resolve({ response: answer === null ? "no json" : JSON.stringify(answer) });
      },
    },
  };
}

const EMPTY = { triage: [], drafting: [], fit: { personas: null, companies: [] } };
const OPTIONS = {
  model: WORKERS_AI_SMALL,
  parts: new Set(["suggestions"] as const),
  limit: null,
  arrivedOn: "2026-11-29",
  synthetic: true,
  ranAt: "2026-11-29T09:00:00.000Z",
};

/** The case's expected suggestions as the model would answer them. */
function rightAnswer(at: number): Answer {
  const item = CASES[at];
  if (item === undefined) throw new Error("the set needs cases");
  return { commitments: item.expect.map((each) => ({ ...each, value: null })) };
}

describe("pnpm eval:real suggested commitments", () => {
  it("CR-133 scores each sent message through the suggestion pipeline with the real model's answer, not the scripted one", async () => {
    // The first three synthetic cases each expect one suggestion.
    expect(CASES.slice(0, 3).map((each) => each.expect.length)).toEqual([1, 1, 1]);
    const { binding, asked } = scriptedBinding([
      // Case 1: the model answers right.
      rightAnswer(0),
      // Case 2: the model finds nothing (wrong when a suggestion is expected).
      { commitments: [] },
      // Case 3: never in shape, asked again once, then skipped.
      null,
      null,
    ]);
    const results = await runRealEvaluation(
      binding,
      { ...EMPTY, suggestions: SUGGESTIONS },
      { ...OPTIONS, limit: 3 },
    );
    if (typeof results.suggestions === "string") throw new Error("suggestions did not run");
    expect(results).toMatchObject({
      triage: "skipped",
      drafting: "skipped",
      fit: "skipped",
      angles: "skipped",
    });
    expect(results.suggestions.score).toMatchObject({ total: 3, correct: 1, passed: false });
    expect(results.suggestions.score.misses.map((miss) => miss.got)).toEqual([[], []]);
    expect(results.suggestions.skipped).toEqual({ invalid_output: 1 });
    // The versioned prompt, on the one model, once per case and once more for the invalid answer.
    expect(asked).toHaveLength(4);
    expect(asked.every((call) => call.system === SUGGEST_SYSTEM)).toBe(true);
    expect(new Set(asked.map((call) => call.model))).toEqual(new Set([WORKERS_AI_SMALL]));

    const text = reportText(results);
    expect(text).toContain("synthetic sets: a smoke test, never a gate result");
    expect(text).toMatch(
      /^Suggested commitments: 1 of 3 sent messages gave exactly the expected suggestions/m,
    );
    expect(text).toContain("  invalid_output: no answer 1 times");
    expect(text).toContain("Set problems: 3 cases, fewer than 20");
  });

  it("CR-133 reads cases without a scripted answer, as the owner's set has none", () => {
    const [first] = CASES;
    if (first === undefined) throw new Error("the set needs cases");
    const owners = { id: first.id, kind: first.kind, message: first.message, expect: first.expect };
    const parsed = parseRealSuggestCases(JSON.stringify(owners), "owner.jsonl");
    expect(parsed).toEqual([owners]);
  });

  it("CR-133 says when there is no suggestion set or suggestions are skipped, asking nothing", async () => {
    const { binding, asked } = scriptedBinding([]);
    const missing = await runRealEvaluation(binding, EMPTY, {
      ...OPTIONS,
      parts: new Set(REAL_PARTS),
      synthetic: false,
    });
    expect(missing.suggestions).toBe("no set");
    expect(reportText(missing)).toContain("Angles: no set\n\nSuggested commitments: no set");
    const skipped = await runRealEvaluation(
      binding,
      { ...EMPTY, suggestions: SUGGESTIONS },
      { ...OPTIONS, parts: new Set(["fit"] as const) },
    );
    expect(skipped.suggestions).toBe("skipped");
    expect(asked).toEqual([]);
  });
});
