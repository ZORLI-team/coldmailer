// CR-131: the suggested-commitments evaluation (CL-AI-05) runs in `pnpm
// verify`. Each synthetic case goes through the pipeline a sent message
// takes: the fixed rules read it, the versioned prompt quotes it and what
// is known, the model runner validates the scripted answer against the
// strict schema (through the fake model server, the existing test double),
// and the answer is narrowed. The floor guards that pipeline, not a model.
import { COMMITMENT_SUGGESTION_EVAL_ACCURACY_MIN } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { createModelRunner } from "../models/index.ts";
import {
  modelsContext,
  provisionedWorkspace,
  server,
  useTriage,
} from "../triage/fixtures/triage.ts";
import { isSuggesting } from "./fixtures/accounts.ts";
import { commitmentsIn } from "./parse.ts";
import { suggestCommitments, type Suggestion } from "./suggest.ts";
import {
  parseSuggestCases,
  scoreSuggestions,
  suggestCaseProblems,
  type SuggestEvalCase,
} from "./suggest-eval.ts";

useTriage();

const SYNTHETIC = import.meta.glob<string>("../../../../../data/eval/synthetic/accounts/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});

function casesOf(): SuggestEvalCase[] {
  return Object.entries(SYNTHETIC).flatMap(([file, text]) => parseSuggestCases(text, file));
}

describe("the suggested-commitments evaluation", () => {
  it("CL-AI-05 CR-131 the synthetic set reaches COMMITMENT_SUGGESTION_EVAL_ACCURACY_MIN through the whole pipeline", async () => {
    const cases = casesOf();
    expect(suggestCaseProblems(cases)).toEqual([]);
    expect(cases.every((item) => item.synthetic === true)).toBe(true);
    const { workspaceId } = await provisionedWorkspace();
    const runner = createModelRunner(modelsContext());
    const found = new Map<string, readonly Suggestion[]>();
    for (const item of cases) {
      server.reply({ match: isSuggesting, content: { commitments: item.answer } });
      const outcome = await suggestCommitments(
        runner,
        { workspaceId, correlationId: newId("cor") },
        {
          subject: "Following up",
          text: item.message,
          ruled: commitmentsIn(item.message),
          known: item.recorded ?? [],
        },
      );
      found.set(item.id, outcome.kind === "suggested" ? outcome.suggestions : []);
    }
    const score = scoreSuggestions(cases, found);
    expect(score.accuracy, JSON.stringify(score.misses)).toBeGreaterThanOrEqual(
      COMMITMENT_SUGGESTION_EVAL_ACCURACY_MIN,
    );
    expect(score.passed).toBe(true);
  });

  it("CL-AI-05 CR-131 scores exact matches and refuses a set that is too small or one-sided", () => {
    const [first, second] = casesOf().filter((item) => item.expect.length > 0);
    if (first === undefined || second === undefined) throw new Error("the set needs cases");
    const score = scoreSuggestions(
      [first, second],
      new Map([[first.id, first.expect.map((each) => ({ ...each, value: null, key: "k" }))]]),
    );
    expect(score).toMatchObject({ total: 2, correct: 1, passed: false });
    expect(suggestCaseProblems([first])).toEqual([
      "1 cases, fewer than 20",
      "no cases with nothing new",
    ]);
    expect(suggestCaseProblems([first, first])).toContain("ids are not unique");
  });
});
