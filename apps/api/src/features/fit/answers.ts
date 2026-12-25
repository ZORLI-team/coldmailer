/**
 * The fit of a company whose research an agent did (CR-185): the persona's
 * hard rules first, as for every company, then the checked answers. A person
 * who turned the research down turned the company down.
 */
import { FIT_SCORE_MAX } from "@ce/core/constants";
import { checkFitRules, fitFromAnswers, type FitCompany } from "@ce/core/fit";
import type { ResearchFacts } from "@ce/db";
import type { AgentFindings } from "../../workflows/research/run.ts";
import { signalBoost, type FitDecision, type ScorePersona } from "./score.ts";

export function fitOfAnswers(
  persona: ScorePersona,
  threshold: number,
  company: FitCompany,
  { found, agent }: { found: ResearchFacts | null; agent: AgentFindings },
): FitDecision {
  const { turnedDown } = agent;
  if (turnedDown !== null)
    return {
      status: "rejected",
      source: "answers",
      reason:
        turnedDown === "" ? "A person turned it down." : `A person turned it down: ${turnedDown}`,
    };
  const hard = checkFitRules(persona, company);
  if (!hard.passed)
    return { status: "rejected", source: "rules", rule: hard.rule, reason: hard.reason };
  const shown = (quote: string | null) => (quote === null ? null : true);
  const verdict = fitFromAnswers(
    {
      ruledOut: (found?.disqualifiers ?? []).map((each) => ({
        ...each,
        answer: shown(each.quote),
      })),
      mustHaves: found?.mustHaves ?? [],
      signals: (found?.signals ?? []).map((rule) => ({ rule, answer: true, quote: null })),
    },
    threshold,
  );
  if (verdict.status === "rejected") return { ...verdict, source: "answers" };
  const boost = signalBoost(persona.siteSignals?.boosted ?? [], company.siteSignals);
  return {
    ...verdict,
    source: "answers",
    score: Math.min(FIT_SCORE_MAX, verdict.score + boost.points),
    reason: [verdict.reason, boost.note].filter((line) => line !== "").join(" "),
  };
}
