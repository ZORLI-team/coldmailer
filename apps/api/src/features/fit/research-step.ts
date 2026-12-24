/**
 * Fit scoring as a step of the research run (F-038; the `score fit` step in
 * `workflows/research/steps.ts`, before `save`): the company and the persona
 * version the run reads for, what research found, the hard rules and, when
 * the research is not thin, the model's score. The fit row and
 * `company.scored` commit together; an unscored company (thin research
 * waits for a person, or the model could not answer) gets its row and no
 * event. A step the Workflow runs again after its commit changes nothing.
 * A run that read the same pages for the same persona version keeps the
 * score the model gave before (CR-178, `unchanged.ts`).
 */
import { FIT_REASON_MAX_CHARACTERS } from "@ce/core/constants";
import { checkFitRules, type FitCompany, type FitSiteSignals } from "@ce/core/fit";
import { and, companies, eq, personaVersions, type ResearchFacts } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { AgentFindings } from "../../workflows/research/run.ts";
import type { ResearchContext } from "../../workflows/research/deps.ts";
import type { ResearchRunParams } from "../../workflows/research/params.ts";
import { companyScored } from "./events.ts";
import { fitOfAnswers, mustHaveMissing } from "./answers.ts";
import type { ScorePersona } from "./prompts/score-v2.ts";
import { scoreCompany, type FitDecision } from "./score.ts";
import { fitOf, saveFitQuery, type FitFields } from "./store.ts";
import { inputsHashOf, keptScoreOf, type KeptScore, type ReadBasis } from "./unchanged.ts";

/** What research found, as the step hands it on. */
export interface ResearchFound {
  /** Why the research is thin, or null. */
  readonly thinReason: string | null;
  readonly brief: string | null;
  readonly facts: ResearchFacts | null;
  /** What the run's `detect signals` step saw (CR-141); null or absent when no page was read. */
  readonly siteSignals?: FitSiteSignals | null;
  /** Set when an agent did the research (CR-185): its checked answers decide, not the model. */
  readonly agent?: AgentFindings | null;
  /** What the extraction read and who answered it (CR-178); null or absent when it did not run. */
  readonly read?: ReadBasis | null;
}

type PersonaVersionRow = typeof personaVersions.$inferSelect;
type CompanyRow = typeof companies.$inferSelect;

export function scorePersonaOf(version: PersonaVersionRow): ScorePersona {
  return {
    name: version.name,
    industries: version.companies.industries,
    employeesMin: version.companies.employeesMin,
    employeesMax: version.companies.employeesMax,
    locations: version.companies.locations,
    signals: version.signals.values,
    keywords: version.keywords.values,
    negatives: version.negatives.values,
    pains: version.pains.values,
    disqualifiers: version.disqualifiers.values,
    ...(version.siteSignals === null
      ? {}
      : {
          siteSignals: {
            required: version.siteSignals.required,
            excluded: version.siteSignals.excluded,
            boosted: version.siteSignals.boosted,
          },
        }),
  };
}

/** Research's answer to each rule that rules a company out (CR-178), a line each. */
function ruledOutLines(facts: ResearchFacts | null): string[] {
  return (facts?.disqualifiers ?? []).map(({ rule, quote }) =>
    quote === null
      ? `Rules a company out, "${rule}": the pages read do not show it`
      : `Rules a company out, "${rule}": the pages show it: "${quote}"`,
  );
}

const SAID = { true: "the pages say yes", false: "the pages say no", null: "the pages do not say" };

/** What the pages say about each thing a company must have (CR-185), a line each. */
const mustHaveLines = (facts: ResearchFacts | null): string[] =>
  (facts?.mustHaves ?? []).map(
    ({ rule, answer }) => `Must have, "${rule}": ${SAID[String(answer) as keyof typeof SAID]}`,
  );

/** Research's brief and fields as the lines the prompt quotes. */
export function researchLines(brief: string | null, facts: ResearchFacts | null): string[] {
  const list = (label: string, values: readonly string[]) =>
    values.length === 0 ? null : `${label}: ${values.join("; ")}`;
  return [
    brief === null ? null : `Brief: ${brief}`,
    facts?.whatTheyDo == null ? null : `What they do: ${facts.whatTheyDo}`,
    facts?.whoTheyServe == null ? null : `Who they serve: ${facts.whoTheyServe}`,
    facts?.teamSize == null ? null : `Team size: ${facts.teamSize}`,
    list("Locations", facts?.locations ?? []),
    list("Hiring", facts?.hiring ?? []),
    list("Tools", facts?.tools ?? []),
    list("Buying signals seen", facts?.signals ?? []),
    ...ruledOutLines(facts),
    ...mustHaveLines(facts),
  ].filter((line) => line !== null);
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

async function decide(
  research: ResearchContext,
  params: ResearchRunParams,
  persona: ScorePersona,
  threshold: number,
  company: CompanyRow,
  found: ResearchFound,
  kept: KeptScore | null,
): Promise<FitDecision> {
  const facts = factsFor(company, found);
  if (found.agent !== undefined && found.agent !== null)
    return fitOfAnswers(persona, threshold, facts, { found: found.facts, agent: found.agent });
  const missing = mustHaveMissing(found.facts);
  if (missing !== null) return missing;
  if (found.thinReason === null && found.brief !== null)
    return await scoreCompany(
      research.runner,
      {
        workspaceId: params.workspaceId,
        scope: params.actor === null ? {} : { memberId: params.actor },
        actor: params.actor,
        correlationId: params.correlationId,
      },
      {
        persona,
        threshold,
        company: {
          name: company.name ?? company.domain,
          domain: company.domain,
          employees: company.employees,
          teamSize: facts.teamSize,
          industry: company.industry,
          location: company.location,
          research: researchLines(found.brief, found.facts),
        },
        facts,
        kept,
      },
    );
  // Thin research is not scored by the model; the rules still turn away what they can.
  const verdict = checkFitRules(persona, facts);
  if (!verdict.passed)
    return { status: "rejected", source: "rules", rule: verdict.rule, reason: verdict.reason };
  return {
    status: "unscored",
    source: "model",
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
  const byAgent = found.agent !== undefined && found.agent !== null;
  const sameRun = existing?.runId === params.runId;
  if (sameRun && !byAgent) return null;
  // A person moved it back (AC-F038-3): a new run keeps their decision, so its contacts and
  // angles are found and written instead of the model rejecting it again (CR-139).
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
    found.read ?? null,
    params.personaVersion,
    company,
    found.siteSignals ?? null,
  );
  // The step ran before for these answers.
  if (sameRun && existing.inputsHash === inputsHash) return null;
  const decision = await decide(
    research,
    params,
    scorePersonaOf(version),
    threshold,
    company,
    found,
    keptScoreOf(existing, inputsHash),
  );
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
    model: "model" in decision ? decision.model : null,
    provider: "provider" in decision ? decision.provider : null,
    promptVersion: "promptVersion" in decision ? decision.promptVersion : null,
    inputsHash: byAgent || decision.source === "model" ? inputsHash : null,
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
