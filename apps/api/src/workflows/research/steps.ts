/**
 * The steps of a research run (F-037), in order. Each first checks that the
 * workspace is still active (AC-F012-2, CR-027) and that the company's brief
 * still names this run; otherwise the run stops (and, for an archived
 * workspace, records why).
 *
 * 1. `read pages`: robots.txt, the R2 cache, fetch and Browser Run (`fetch/`).
 *    Charged in hosted mode (F-050, AC-F050-1): credits are held before it,
 *    and settled at the Browser Run time it used (CR-072); with too few
 *    credits the run stops as `no_credits` before its work.
 * 2. `hand over`: the research becomes a task for an agent of the workspace
 *    (CR-185), and this instance ends. A second one starts from the task's
 *    result with `read answers` (`agent-steps.ts`). A site that could not be
 *    read makes no task: the run goes on as thin research.
 * 3. `detect signals`: the site signals the stored pages show, no request
 *    of its own (CR-141, `signals.ts`), and the workspace's own (CR-180);
 *    the quotable ones follow the evidence.
 * 4. `score fit`: the persona's hard rules, then the checked answers
 *    (`features/fit`).
 * 5. `find contacts`: people on the saved pages who match the persona, their
 *    addresses and each address's checks (T-050, `features/contacts`); not
 *    for a company fit scoring rejected.
 * 6. `save`: the brief, evidence and site signals with `research.completed`,
 *    after which first emails are asked for; thin research is flagged for
 *    review (AC-F037-4).
 */
import { RESEARCH_COMPANY, type Kept } from "@ce/core/tasks";
import { companies, eq, personaVersions, and } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { findContactsInRun } from "../../features/contacts/index.ts";
import { scoreFit } from "../../features/fit/index.ts";
import { agentsDo } from "../../features/tasks/replies/setting.ts";
import { personaOf } from "../../features/tasks/research/asks.ts";
import { keepsOf, saveKept } from "../../features/tasks/research/keeps.ts";
import { handOverStep, readAnswersStep } from "./agent-steps.ts";
import { researchEvent } from "./events.ts";
import { readSite } from "./fetch/fetcher.ts";
import type { ResearchStep } from "./run.ts";
import { detectable, ownSignalsOf } from "../../features/site-signals/own/store.ts";
import { fitSignalsOf, readSignals, signalQueries, withSignalEvidence } from "./signals.ts";
import { charged, end, endRun, guarded, type StepContext } from "./step.ts";
import { saveQueries } from "./store.ts";

export { endRun, type StepContext } from "./step.ts";

export const readPagesStep = charged("read pages", async (context, state) => {
  const { research, params } = context;
  const workspace = research.runtime.db.forWorkspace(params.workspaceId);
  // Nobody would answer from the pages, so none is read.
  if (!(await agentsDo(workspace, RESEARCH_COMPANY)))
    return end(await endRun(context, "switched_off", "stopped"));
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
  if (company === undefined || version === undefined)
    return end(await endRun(context, "not_found"));
  const site = await readSite(
    research.site,
    company.domain,
    version.research.pages,
    version.research.maxPages,
  );
  return {
    kind: "continue",
    state: { ...state, pages: site.pages, siteThin: site.thinReason },
  };
});

export const detectSignalsStep = guarded("detect signals", async (context, state) => {
  const { research, params } = context;
  const pages = state.extraction?.pages ?? state.pages;
  const own = await ownSignalsOf(research.runtime.db.forWorkspace(params.workspaceId));
  const signals = await readSignals(research.site.cache, pages, own.map(detectable));
  const extraction =
    state.extraction === null || signals === null
      ? state.extraction
      : withSignalEvidence(state.extraction, signals);
  return { kind: "continue", state: { ...state, extraction, signals } };
});

export const scoreFitStep = guarded("score fit", async (context, state) => {
  const { extraction } = state;
  await scoreFit(context.research, context.params, {
    thinReason: state.siteThin ?? extraction?.thinReason ?? null,
    brief: extraction?.brief ?? null,
    facts: extraction?.facts ?? null,
    siteSignals: fitSignalsOf(state.signals ?? null),
    read: extraction,
    agent: state.agent ?? null,
  });
  return { kind: "continue", state };
});

/** Saves what the goal asks to keep about the company and the people just found (CR-255). */
async function keepAnswers({ research, params }: StepContext, kept: readonly Kept[]) {
  if (kept.length === 0) return;
  const { runtime, logger } = research;
  const { workspaceId, companyId, actor } = params;
  const repository = runtime.db.forWorkspace(workspaceId);
  const persona = await personaOf(repository, params);
  if (persona === null) return;
  const keeps = await keepsOf(research, workspaceId, persona);
  const context = { db: runtime.db, workspaceId, logger, now: runtime.now };
  await saveKept(context, { companyId, actor: actor ?? "system" }, keeps, kept);
}

export const findContactsStep = guarded("find contacts", async (context, state) => {
  const found = await findContactsInRun(
    context.research,
    context.params,
    state.extraction?.pages ?? state.pages,
    { named: state.agent?.people ?? [], fromTools: state.agent?.toolPeople ?? [] },
    state.agent?.timeZone ?? null,
  );
  await keepAnswers(context, state.agent?.kept ?? []);
  const { extraction } = state;
  const notSaved = found?.notSaved ?? [];
  if (extraction === null || notSaved.length === 0) return { kind: "continue", state };
  const facts = { ...extraction.facts, peopleNotSaved: [...notSaved] };
  return { kind: "continue", state: { ...state, extraction: { ...extraction, facts } } };
});

export const saveStep = guarded("save", async (context, state, brief) => {
  const { research, params } = context;
  const { runtime, logger } = research;
  const workspace = runtime.db.forWorkspace(params.workspaceId);
  const { extraction } = state;
  const thinReason = state.siteThin ?? extraction?.thinReason ?? null;
  const pages = extraction?.pages ?? state.pages;
  const kept = extraction?.evidence.length ?? 0;
  const uow = workspace.unitOfWork();
  const saved = { thinReason, pages, extraction };
  const now = runtime.now();
  for (const query of saveQueries(workspace, brief, params, saved, now)) uow.add(query);
  if (state.signals !== undefined && state.signals !== null)
    for (const query of signalQueries(
      workspace,
      { companyId: params.companyId, run: brief.run, runId: params.runId },
      state.signals,
      now,
    ))
      uow.add(query);
  await commitAndDispatch(
    runtime,
    uow,
    [
      researchEvent(runtime, "research.completed", params, {
        thin: thinReason !== null,
        thinReason,
        pagesRead: pages.filter((page) => page.outcome === "read").length,
        evidence: kept,
      }),
    ],
    logger,
  );
  logger.info("research saved", { runId: params.runId, thinReason, evidence: kept });
  return end({ status: thinReason === null ? "completed" : "thin", reason: thinReason });
});

/** The run's steps, in order. */
export const RESEARCH_STEPS: readonly ResearchStep<StepContext>[] = [
  readPagesStep,
  handOverStep,
  detectSignalsStep,
  scoreFitStep,
  findContactsStep,
  saveStep,
];

/** The steps after an agent did the research (CR-185), from its answers. */
export const STEPS_AFTER_AGENT: readonly ResearchStep<StepContext>[] = [
  readAnswersStep,
  detectSignalsStep,
  scoreFitStep,
  findContactsStep,
  saveStep,
];
