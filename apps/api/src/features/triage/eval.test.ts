// T-033: the triage evaluation (CL-AI-05) runs in `pnpm verify`. Each
// labelled reply goes through the pipeline a stored message takes: a Gmail
// reply with our email quoted under it, parsed and cleaned, the versioned
// prompt, the model runner with schema validation, and the confidence rule.
// The owner's real set (data/eval/triage/*.jsonl) is used when present,
// else the synthetic one. Offline, the classifier is the reference
// stand-in from @ce/testing, so the floor guards the pipeline (what text
// reaches the classifier and how its answer is read), not a real model.
import { TRIAGE_EVAL_ACCURACY_MIN } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { gmailReply } from "@ce/testing/fixtures/mime";
import { parseEvalLines, type EvalCase } from "@ce/testing/fixtures/triage";
import { describe, expect, it } from "vitest";
import { createModelRunner } from "../models/index.ts";
import { classifyReply, decide } from "./classify.ts";
import { pickEvalSet, scoreTriage, setProblems, type EvalOutcome } from "./eval.ts";
import { readRaw } from "./read.ts";
import {
  clock,
  modelsContext,
  provisionedWorkspace,
  useReference,
  useTriage,
} from "./fixtures/triage.ts";

useTriage();

const REAL = import.meta.glob<string>("../../../../../data/eval/triage/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});
const SYNTHETIC = import.meta.glob<string>("../../../../../data/eval/synthetic/triage/*.jsonl", {
  query: "?raw",
  import: "default",
  eager: true,
});

const ARRIVED = Date.UTC(2026, 10, 16, 9, 30);

function casesOf(files: Readonly<Record<string, string>>): EvalCase[] {
  return Object.entries(files).flatMap(([file, text]) => parseEvalLines(text, file));
}

async function outcomeOf(
  runner: ReturnType<typeof createModelRunner>,
  workspaceId: Parameters<typeof classifyReply>[1]["workspaceId"],
  item: EvalCase,
): Promise<EvalOutcome> {
  const raw = gmailReply({
    from: { name: "Prospect", address: "prospect@example.com" },
    to: { name: "Sam Rivera", address: "sam@example.com" },
    subject: "Quick question",
    inReplyTo: "<cold-1@example.com>",
    text: item.reply,
    quote: item.last_sent,
    at: ARRIVED,
  }).raw;
  const read = await readRaw(new TextEncoder().encode(raw));
  const decision = decide(
    await classifyReply(
      runner,
      { workspaceId, correlationId: newId("cor") },
      {
        arrivedOn: new Date(ARRIVED).toISOString().slice(0, 10),
        automatic: false,
        subject: read.subject,
        reply: read.text,
        attachments: read.attachments,
        lastSent: item.last_sent,
      },
    ),
  );
  return {
    id: item.id,
    intent: decision.intent,
    needsReview: decision.status === "needs_review",
    returnDate: decision.details?.returnDate ?? null,
    referralEmail: decision.details?.referral?.email ?? null,
  };
}

describe("the triage evaluation", () => {
  it("CL-AI-05 AC-F027-2 the labelled set reaches TRIAGE_EVAL_ACCURACY_MIN through the whole pipeline", async () => {
    const { source, files } = pickEvalSet(REAL, SYNTHETIC);
    const cases = casesOf(files);
    expect(setProblems(cases)).toEqual([]);
    if (source === "synthetic") expect(cases.every((item) => item.synthetic === true)).toBe(true);

    useReference();
    clock.set(ARRIVED);
    const { workspaceId } = await provisionedWorkspace();
    const runner = createModelRunner(modelsContext());
    const outcomes: EvalOutcome[] = [];
    for (const item of cases) outcomes.push(await outcomeOf(runner, workspaceId, item));

    const score = scoreTriage(cases, outcomes);
    expect(score.total).toBe(cases.length);
    expect(
      score.passed,
      JSON.stringify({ source, accuracy: score.accuracy, misses: score.misses }),
    ).toBe(true);
    for (const field of [score.returnDates, score.referrals])
      expect(field.correct).toBeGreaterThanOrEqual(field.total * TRIAGE_EVAL_ACCURACY_MIN);
  });

  it("CL-AI-05 scores per intent and refuses a set that is too small or lopsided", () => {
    const labels = [
      { id: "a", intent: "interested" },
      { id: "b", intent: "unsubscribe" },
    ];
    const score = scoreTriage(labels, [
      { id: "a", intent: "interested", needsReview: false, returnDate: null, referralEmail: null },
      {
        id: "b",
        intent: "not_interested",
        needsReview: true,
        returnDate: null,
        referralEmail: null,
      },
    ]);
    expect(score).toMatchObject({
      total: 2,
      correct: 1,
      accuracy: 0.5,
      needsReview: 1,
      passed: false,
      perIntent: { interested: { total: 1, correct: 1 }, unsubscribe: { total: 1, correct: 0 } },
      misses: [{ id: "b", expected: "unsubscribe", got: "not_interested" }],
    });
    expect(setProblems(labels)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^2 replies, fewer than/),
        expect.stringMatching(/^question: 0 replies/),
      ]),
    );
    expect(setProblems([...labels, { id: "a", intent: "question" }])).toContain(
      "ids are not unique",
    );
    expect(pickEvalSet({}, { s: 1 }).source).toBe("synthetic");
    expect(pickEvalSet({ r: 1 }, { s: 1 })).toEqual({ source: "real", files: { r: 1 } });
  });
});
