/**
 * Fit scoring as a step of the research run (F-038; the `score fit` step in
 * `workflows/research/steps.ts`, before `save`): the company and the persona
 * version the run reads for, what research found, the hard rules and the
 * checked answers of the agent that did it (CR-185). The fit row and
 * `company.scored` commit together; an unscored company (thin research
 * waits for a person) gets its row and no event. A step the Workflow runs
 * again after its commit changes nothing.
 */
import { FIT_REASON_MAX_CHARACTERS } from "@ce/core/constants";
import { checkFitRules, type FitCompany, type FitSiteSignals } from "@ce/core/fit";
import { and, companies, eq, personaVersions, type ResearchFacts } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { AgentFindings } from "../../workflows/research/run.ts";
import type { ResearchContext } from "../../workflows/research/deps.ts";
import type { ResearchRunParams } from "../../workflows/research/params.ts";
import { companyScored } from "./events.ts";
import { fitOfAnswers } from "./answers.ts";
import type { FitDecision, ScorePersona } from "./score.ts";
import { fitOf, saveFitQuery, type FitFields } from "./store.ts";
import { inputsHashOf, type ReadBasis } from "./unchanged.ts";

/** What research found, as the step hands it on. */
export interface ResearchFound {
  /** Why the research is thin, or null. */
  readonly thinReason: string | null;
  readonly brief: string | null;
  readonly facts: ResearchFacts | null;
  /** What the run's `detect signals` step saw (CR-141); null or absent when no page was read. */
  readonly siteSignals?: FitSiteSignals | null;
  /** What the agent that did the research says beside the answers; null when nobody did it. */
  readonly agent: AgentFindings | null;
  /** The answers' own hash; null when there are none. */
  readonly read: ReadBasis | null;
}

type PersonaVersionRow = typeof personaVersions.$inferSelect;
type CompanyRow = typeof companies.$inferSelect;

export function scorePersonaOf(version: PersonaVersionRow): ScorePersona {
  const { companies: wanted, siteSignals } = version;
  return {
    employeesMin: wanted.employeesMin,
    employeesMax: wanted.employeesMax,
    locations: wanted.locations,
    negatives: version.negatives.values,
    disqualifiers: version.disqualifiers.values,
    ...(siteSignals === null
      ? {}
      : {
          siteSignals: {
            required: siteSignals.required,
            excluded: siteSignals.excluded,
            boosted: siteSignals.boosted,
          },
        }),
  };
}

export function factsFor(
  company: Pick<CompanyRow, "employees" | "location" | "industry">,
  found: ResearchFound,
): FitCompany {
  const { facts } = found;
  return {
    employees: company.employees,
    location: company.location,
    industry: company.industry,
    teamSize: facts?.teamSize ?? null,
    locations: facts?.locations ?? [],
    text: [found.brief, facts?.whatTheyDo, facts?.whoTheyServe].filter(
      (line): line is string => typeof line === "string",
    ),
    siteSignals: found.siteSignals ?? null,
  };
}

function decide(
  persona: ScorePersona,
  threshold: number,
  company: CompanyRow,
  found: ResearchFound,
): FitDecision {
  const facts = factsFor(company, found);
  if (found.agent !== null)
    return fitOfAnswers(persona, threshold, facts, { found: found.facts, agent: found.agent });
  // Nobody researched it: the rules still turn away what they can.
  const verdict = checkFitRules(persona, facts);
  if (!verdict.passed)
    return { status: "rejected", source: "rules", rule: verdict.rule, reason: verdict.reason };
  return {
    status: "unscored",
    source: "rules",
    reason: `Research was thin (${found.thinReason ?? "no brief"}); a person reviews it first.`,
  };
}

export async function scoreFit(
  research: ResearchContext,
  params: ResearchRunParams,
  found: ResearchFound,
): Promise<FitDecision | null> {
  const { runtime, logger } = research;
  const workspace = runtime.db.forWorkspace(params.workspaceId);
  const existing = await fitOf(workspace, params.companyId, params.personaId);
  // A task that was reopened gives the same run new answers, and those are scored.
  const byAgent = found.agent !== null;
  const sameRun = existing?.runId === params.runId;
  if (sameRun && !byAgent) return null;
  // A person moved it back (AC-F038-3): a new run keeps their decision, so its contacts and
  // angles are found and written instead of being rejected again (CR-139).
  if (
    existing !== null &&
    existing.movedBackAt !== null &&
    existing.status === "accepted" &&
    existing.personaId === params.personaId
  ) {
    const kept: FitFields = { ...existing, runId: params.runId, scoredAt: runtime.now() };
    await workspace
      .unitOfWork()
      .add(saveFitQuery(workspace, existing, kept))
      .commit();
    logger.info("fit kept as moved back", { runId: params.runId });
    return null;
  }
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, params.companyId),
    limit: 1,
  });
  const [version] = await workspace.select(personaVersions, {
    where: and(
      eq(personaVersions.personaId, params.personaId),
      eq(personaVersions.version, params.personaVersion),
    ),
    limit: 1,
  });
  if (company === undefined || version === undefined) return null;
  const threshold = version.research.fitThreshold;
  const inputsHash = await inputsHashOf(
    found.read,
    params.personaVersion,
    company,
    found.siteSignals ?? null,
  );
  // The step ran before for these answers.
  if (sameRun && existing.inputsHash === inputsHash) return null;
  const decision = decide(scorePersonaOf(version), threshold, company, found);
  const fields: FitFields = {
    companyId: params.companyId,
    personaId: params.personaId,
    personaVersion: params.personaVersion,
    runId: params.runId,
    status: decision.status,
    source: decision.source,
    score: "score" in decision ? (decision.score ?? null) : null,
    threshold,
    rule: "rule" in decision ? (decision.rule ?? null) : null,
    reason: decision.reason.slice(0, FIT_REASON_MAX_CHARACTERS),
    model: null,
    provider: null,
    promptVersion: null,
    inputsHash: byAgent ? inputsHash : null,
    scoredAt: runtime.now(),
    movedBackBy: null,
    movedBackAt: null,
  };
  const { status } = fields;
  const events =
    status === "unscored"
      ? []
      : [
          companyScored(
            { ...runtime, actor: params.actor, correlationId: params.correlationId },
            params.workspaceId,
            { ...fields, status },
          ),
        ];
  await commitAndDispatch(
    runtime,
    workspace.unitOfWork().add(saveFitQuery(workspace, existing, fields)),
    events,
    logger,
  );
  logger.info("fit scored", { runId: params.runId, status, source: decision.source });
  return decision;
}
