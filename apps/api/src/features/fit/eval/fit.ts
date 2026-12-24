/**
 * Runs a fit evaluation set through fit scoring itself (`scoreCompany`):
 * the hard rules, the versioned prompt, the runner's validation and the
 * persona's threshold, exactly as a research run scores a company. The
 * runner decides who answers: a stand-in in `pnpm verify`, staging's
 * Workers AI in `pnpm eval:real`.
 */
import { newId, type Id } from "@ce/core/ids";
import type { ResearchFacts } from "@ce/db";
import type { ModelRunner } from "../../models/index.ts";
import { factsFor, researchLines } from "../research-step.ts";
import { scoreCompany } from "../score.ts";
import type { EvalPersona, FitCase, FitOutcome } from "./set.ts";

const NO_FACTS: ResearchFacts = {
  whatTheyDo: null,
  whoTheyServe: null,
  teamSize: null,
  locations: [],
  hiring: [],
  tools: [],
  signals: [],
};

/** The outcome of one case; `calls` counts what the runner was asked before it. */
export async function evaluateFitCase(
  runner: ModelRunner,
  calls: () => number,
  workspaceId: Id<"ws">,
  persona: EvalPersona,
  item: FitCase,
): Promise<FitOutcome> {
  const { company } = item;
  const facts = company.facts ?? NO_FACTS;
  const before = calls();
  const row = {
    employees: company.employees,
    location: company.location,
    industry: company.industry,
    name: company.name,
    domain: company.domain,
  };
  const decision = await scoreCompany(
    runner,
    { workspaceId, correlationId: newId("cor") },
    {
      persona,
      threshold: persona.threshold,
      company: { ...row, teamSize: facts.teamSize, research: researchLines(company.brief, facts) },
      facts: factsFor(row, {
        thinReason: null,
        brief: company.brief,
        facts,
        siteSignals: company.siteSignals ?? null,
      }),
    },
  );
  return {
    id: item.id,
    status: decision.status,
    rule: "rule" in decision ? (decision.rule ?? null) : null,
    score: "score" in decision ? (decision.score ?? null) : null,
    modelCalls: calls() - before,
  };
}

/** Every case in order, one at a time (the real model is not asked in parallel). */
export async function evaluateFitSet(
  runner: ModelRunner,
  calls: () => number,
  cases: readonly FitCase[],
  personas: Readonly<Record<string, EvalPersona>>,
): Promise<FitOutcome[]> {
  const workspaceId = newId("ws");
  const outcomes: FitOutcome[] = [];
  for (const item of cases) {
    const persona = personas[item.persona];
    if (persona === undefined) continue;
    outcomes.push(await evaluateFitCase(runner, calls, workspaceId, persona, item));
  }
  return outcomes;
}
