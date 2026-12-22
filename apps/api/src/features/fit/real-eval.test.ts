// T-049 step 4 (CR-052, CR-054): `pnpm eval:real` scores triage, drafting
// and fit with staging's Workers AI by hand, outside `pnpm verify`. Here it
// runs on the synthetic sets with a fake binding (the triage and fit
// stand-ins, a fixed draft) and a fake Cloudflare API: no model, no real
// host and no token is reached.
import { WORKERS_AI_SMALL } from "@ce/adapters/models";
import { referenceTriage } from "@ce/testing/fixtures/triage";
import { describe, expect, it } from "vitest";
import { CLOUDFLARE_API } from "../../platform/cloudflare/api.ts";
import { DRAFT_SYSTEM } from "../drafting/prompts/draft-v3.ts";
import { cleanAnswer } from "../drafting/fixtures/context.ts";
import { reportText } from "./eval/real/report.ts";
import { REAL_PARTS, runRealEvaluation, type RealSets, type SetFile } from "./eval/real/run.ts";
import { restBinding } from "./eval/real/workers-ai.ts";
import { standInScore } from "./fixtures/stand-in.ts";
import { FIT_SCORE_SYSTEM } from "./prompts/score-v1.ts";

const FILES = import.meta.glob<string>("../../../../../data/eval/synthetic/*/*", {
  query: "?raw",
  import: "default",
  eager: true,
});

function filesOf(folder: string, ending: string): SetFile[] {
  return Object.entries(FILES)
    .filter(([file]) => file.includes(`/synthetic/${folder}/`) && file.endsWith(ending))
    .map(([file, text]) => ({ file, text }));
}

const SETS: RealSets = {
  triage: filesOf("triage", ".jsonl"),
  drafting: filesOf("drafting", ".jsonl"),
  fit: {
    personas: filesOf("fit", "personas.json")[0] ?? null,
    companies: filesOf("fit", ".jsonl"),
  },
};

interface Message {
  role: string;
  content: string;
}

/** A Workers AI binding answering each pipeline's prompt as its stand-in would. */
function fakeBinding() {
  const models: string[] = [];
  return {
    models,
    binding: {
      run(model: string, inputs: Readonly<Record<string, unknown>>) {
        models.push(model);
        const messages = inputs["messages"] as Message[];
        const system = messages[0]?.content ?? "";
        const user = messages.at(-1)?.content ?? "";
        const answer =
          system === FIT_SCORE_SYSTEM
            ? standInScore(user)
            : system === DRAFT_SYSTEM
              ? cleanAnswer()
              : referenceTriage(user);
        return Promise.resolve({ response: JSON.stringify(answer) });
      },
    },
  };
}

const OPTIONS = {
  model: WORKERS_AI_SMALL,
  parts: new Set(REAL_PARTS),
  limit: 6,
  arrivedOn: "2026-11-16",
  synthetic: true,
  ranAt: "2026-11-16T09:00:00.000Z",
};

describe("pnpm eval:real", () => {
  it("CR-052 CR-054 scores triage, drafting and fit through their own pipelines and prints the results", async () => {
    const { binding, models } = fakeBinding();
    const results = await runRealEvaluation(binding, SETS, OPTIONS);
    expect(new Set(models)).toEqual(new Set([WORKERS_AI_SMALL]));
    if (typeof results.triage === "string") throw new Error("triage did not run");
    if (typeof results.drafting === "string") throw new Error("drafting did not run");
    if (typeof results.fit === "string") throw new Error("fit did not run");
    expect(results.triage.score.total).toBe(6);
    expect(results.triage.score.correct).toBeGreaterThan(0);
    expect(results.drafting.checker.total).toBe(6);
    const { generation } = results.drafting;
    expect(
      generation.passedFirst + generation.passedAfterRegeneration + generation.needsInput,
    ).toBe(6);
    expect(results.fit.score.total).toBe(6);
    expect(results.fit.score.correct).toBe(6);
    expect(results.tally.calls).toBeGreaterThanOrEqual(6 + 6 + 1);

    const text = reportText(results);
    expect(text).toContain("synthetic sets: a smoke test, never a gate result");
    expect(text).toMatch(/^Triage: \d+ of 6 intents right/m);
    expect(text).toMatch(/^Drafting checker: \d+ of 6 cases judged exactly/m);
    expect(text).toMatch(/^Drafting with the model: \d+ of 6 passed every check first time/m);
    expect(text).toContain("Fit: 6 of 6 companies accepted or rejected right (100.0%)");
    // A small set is scored but named as too small for a result.
    expect(text).toContain("Set problems: 6 replies, fewer than 150");
  });

  it("CR-052 says which sets are missing or skipped, asking nothing", async () => {
    const { binding, models } = fakeBinding();
    const results = await runRealEvaluation(
      binding,
      { triage: [], drafting: SETS.drafting, fit: { personas: null, companies: [] } },
      { ...OPTIONS, parts: new Set(["triage", "fit"] as const), synthetic: false },
    );
    expect(results).toMatchObject({ triage: "no set", drafting: "skipped", fit: "no set" });
    expect(models).toEqual([]);
    expect(reportText(results)).toContain("Triage: no set\n\nDrafting: skipped\n\nFit: no set");
  });

  it("CR-052 calls Workers AI through Cloudflare's API with the token, and says why a call failed", async () => {
    const asked: { url: string; init: RequestInit }[] = [];
    const answers = [
      Response.json({ success: true, result: { response: "{}" }, errors: [] }),
      Response.json(
        { success: false, errors: [{ code: 10000, message: "Authentication error" }] },
        { status: 401 },
      ),
    ];
    const binding = restBinding({
      accountId: "acc 1",
      token: "fake-token",
      fetch: (url, init) => {
        asked.push({ url, init });
        return Promise.resolve(answers.shift() ?? new Response("nothing", { status: 500 }));
      },
    });
    expect(await binding.run(WORKERS_AI_SMALL, { messages: [] })).toEqual({ response: "{}" });
    expect(asked[0]?.url).toBe(`${CLOUDFLARE_API}/accounts/acc%201/ai/run/${WORKERS_AI_SMALL}`);
    expect(new Headers(asked[0]?.init.headers).get("Authorization")).toBe("Bearer fake-token");
    expect(asked[0]?.init.body).toBe(JSON.stringify({ messages: [] }));
    await expect(binding.run(WORKERS_AI_SMALL, {})).rejects.toThrow(
      "Workers AI answered 401: Authentication error",
    );
    await expect(binding.run(WORKERS_AI_SMALL, {})).rejects.toThrow("Workers AI answered 500");
  });
});
