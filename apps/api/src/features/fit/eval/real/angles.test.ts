// T-081 (CR-075): `pnpm eval:real` scores angles: the angle checker on the
// labelled cases (code, no model) and, for each case's context, the first
// emails the model writes with the angle writer's own prompt, checks and
// one regeneration. Here it runs on the synthetic set with a fake Workers
// AI binding that answers from a script: no model, no real host and no
// token is reached.
import { WORKERS_AI_SMALL } from "@ce/adapters/models";
import { describe, expect, it } from "vitest";
import { parseAngleCases } from "../../../angles/eval.ts";
import { cleanAngle } from "../../../angles/fixtures/context.ts";
import { ANGLE_SYSTEM } from "../../../angles/prompts/angle-v2.ts";
import type { AngleAnswer } from "../../../angles/schema.ts";
import { reportText } from "./report.ts";
import { REAL_PARTS, runRealEvaluation, type SetFile } from "./run.ts";

const FILES = import.meta.glob<string>("../../../../../../../data/eval/synthetic/angles/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});
const ANGLES: SetFile[] = Object.entries(FILES).map(([file, text]) => ({ file, text }));
const CASES = ANGLES.flatMap((each) => parseAngleCases(each.text, each.file));

/** An answer citing a piece of evidence the context does not have. */
function unknownSource(): AngleAnswer {
  const clean = cleanAngle();
  return {
    ...clean,
    claims: clean.claims.map((claim, at) =>
      at === 0 ? { ...claim, sources: [{ label: "E9", quote: "monthly retainers" }] } : claim,
    ),
  };
}

interface Message {
  role: string;
  content: string;
}

/** A binding answering the angle prompt from a script, one answer per call (then clean ones); null answers what is not JSON. */
function scriptedBinding(script: readonly (AngleAnswer | null)[]) {
  const asked: { model: string; system: string; user: string }[] = [];
  return {
    asked,
    binding: {
      run(model: string, inputs: Readonly<Record<string, unknown>>) {
        const messages = inputs["messages"] as Message[];
        asked.push({
          model,
          system: messages[0]?.content ?? "",
          user: messages.at(-1)?.content ?? "",
        });
        const answer = asked.length > script.length ? cleanAngle() : script[asked.length - 1];
        return Promise.resolve({ response: answer === null ? "no json" : JSON.stringify(answer) });
      },
    },
  };
}

const EMPTY = { triage: [], drafting: [], fit: { personas: null, companies: [] } };
const OPTIONS = {
  model: WORKERS_AI_SMALL,
  parts: new Set(["angles"] as const),
  limit: null,
  arrivedOn: "2026-11-19",
  synthetic: true,
  ranAt: "2026-11-19T09:00:00.000Z",
};

describe("pnpm eval:real angles", () => {
  it("T-081 AC-F040-2 scores the angle checker on the labelled cases with code, asking no model for it", async () => {
    const { binding, asked } = scriptedBinding([]);
    const results = await runRealEvaluation(
      binding,
      { ...EMPTY, angles: ANGLES },
      { ...OPTIONS, limit: 1 },
    );
    if (typeof results.angles === "string") throw new Error("angles did not run");
    expect(results).toMatchObject({ triage: "skipped", drafting: "skipped", fit: "skipped" });
    // One case: one first email written, clean at the first try.
    expect(asked).toHaveLength(1);
    expect(results.angles.checker.total).toBe(1);

    const all = await runRealEvaluation(binding, { ...EMPTY, angles: ANGLES }, OPTIONS);
    if (typeof all.angles === "string") throw new Error("angles did not run");
    const { checker } = all.angles;
    expect(checker.total).toBe(CASES.length);
    expect(all.angles.problems).toEqual([]);
    // As `pnpm verify` scores the synthetic set: the two fabrications code cannot see are missed.
    expect(checker.correct).toBe(CASES.length - 2);
    expect(checker.clean.correct).toBe(checker.clean.total);
    expect(checker.misses.map((miss) => miss.expected)).toEqual([
      ["claim_uncited"],
      ["claim_uncited"],
    ]);
  });

  it("T-081 AC-F040-2 counts first emails that pass first time, after the one regeneration, or end flagged", async () => {
    const { binding, asked } = scriptedBinding([
      // Case 1 passes first time.
      cleanAngle(),
      // Case 2 fails, then passes when written again.
      unknownSource(),
      cleanAngle(),
      // Case 3 fails twice and ends flagged.
      unknownSource(),
      unknownSource(),
      // Case 4 never answers in shape: flagged, with no answer.
      null,
      null,
    ]);
    const results = await runRealEvaluation(
      binding,
      { ...EMPTY, angles: ANGLES },
      { ...OPTIONS, limit: 4 },
    );
    if (typeof results.angles === "string") throw new Error("angles did not run");
    expect(results.angles.writing).toEqual({
      total: 4,
      passedFirst: 1,
      passedAfterRegeneration: 1,
      flagged: 2,
      failedChecks: { unknown_source: 1, claim_uncited: 1 },
      failures: { invalid_output: 1 },
    });
    // The angle writer's own prompt, on the one model; the regeneration names the failed check.
    expect(new Set(asked.map((call) => call.model))).toEqual(new Set([WORKERS_AI_SMALL]));
    expect(asked.every((call) => call.system === ANGLE_SYSTEM)).toBe(true);
    expect(asked[2]?.user).toContain("unknown_source");
    expect(asked).toHaveLength(7);
    expect(results.tally).toMatchObject({ calls: 5, invalid: 2 });

    const text = reportText(results);
    expect(text).toContain("synthetic sets: a smoke test, never a gate result");
    expect(text).toMatch(/^Angle checker: \d+ of 4 cases judged exactly/m);
    expect(text).toContain(
      "First emails with the model: 1 of 4 passed every check first time, 1 after one regeneration, 2 ended flagged",
    );
    expect(text).toContain("  unknown_source: failed 1 times");
    expect(text).toContain("  invalid_output: no answer 1 times");
    // A small set is scored but named as too small for a result.
    expect(text).toContain("Set problems: 4 cases, fewer than 40");
  });

  it("T-081 says when there is no angle set or angles are skipped, asking nothing", async () => {
    const { binding, asked } = scriptedBinding([]);
    const missing = await runRealEvaluation(binding, EMPTY, {
      ...OPTIONS,
      parts: new Set(REAL_PARTS),
      synthetic: false,
    });
    expect(missing.angles).toBe("no set");
    expect(reportText(missing)).toContain("Fit: no set\n\nAngles: no set");
    const skipped = await runRealEvaluation(
      binding,
      { ...EMPTY, angles: ANGLES },
      { ...OPTIONS, parts: new Set(["fit"] as const) },
    );
    expect(skipped.angles).toBe("skipped");
    expect(asked).toEqual([]);
  });
});
