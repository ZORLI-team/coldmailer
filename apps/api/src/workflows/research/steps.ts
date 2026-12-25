/**
 * The steps of a research run (F-037), in order. Each first checks that the
 * workspace is still active (AC-F012-2, CR-027) and that the company's brief
 * still names this run; otherwise the run stops (and, for an archived
 * workspace, records why). Fit scoring (T-049), contact finding (T-050) and
 * angles (T-051) add their steps here, before `save`.
 *
 * 1. `read pages`: robots.txt, the R2 cache, fetch and Browser Run (`fetch/`).
 *    Where the workspace's agents do the research, `ask an agent` then ends
 *    this instance, and a second one goes on from step 3 (`agent-steps.ts`).
 * 2. `extract`: the model's brief and fields, the quotes verified (`extract/`).
 * 3. `detect signals`: the site signals the stored pages show, no request
 *    of its own (CR-141, `signals.ts`), and the workspace's own (CR-180); the quotable ones follow the evidence.
 * 4. `score fit`: the persona's hard rules, then the model's score (T-049,
 *    `features/fit`); thin research is not scored by the model.
 * 5. `find contacts`: people on the saved pages who match the persona, their
 *    addresses and each address's checks (T-050, `features/contacts`); not
 *    for a company fit scoring rejected.
 * 6. `write angles`: for a company fit scoring accepted, each contact's
 *    angle and first email from the run's evidence, checked by code
 *    (T-051, `features/angles`); not for thin research.
 * 7. `save`: the brief, evidence and site signals with `research.completed`; thin research
 *    is flagged for review (AC-F037-4).
 *
 * Steps 1, 2 and 4 to 6 are charged in hosted mode (F-050, AC-F050-1): credits are
 * held before each, and settled at the Workers AI tokens and Browser Run
 * time it used (CR-051, CR-072); with too few credits the run stops as
 * `no_credits` before the step's work.
 */
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { companies, eq, personaVersions, and } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { writeAnglesInRun } from "../../features/angles/index.ts";
import { findContactsInRun } from "../../features/contacts/index.ts";
import { agentsDo } from "../../features/tasks/replies/setting.ts";
import { scoreFit } from "../../features/fit/index.ts";
import { askAgentStep, readAnswersStep } from "./agent-steps.ts";
import { researchEvent } from "./events.ts";
import { extract, sourcePages } from "./extract/extract.ts";
import { readSite } from "./fetch/fetcher.ts";
import type { ResearchStep } from "./run.ts";
import { detectable, ownSignalsOf } from "../../features/site-signals/own/store.ts";
import { fitSignalsOf, readSignals, signalQueries, withSignalEvidence } from "./signals.ts";
import { charged, end, endRun, guarded, type StepContext, type StepWork } from "./step.ts";
import { saveQueries } from "./store.ts";

export { endRun, type StepContext } from "./step.ts";

export const readPagesStep = charged("read pages", async (context, state) => {
  const { research, params } = context;
  const workspace = research.runtime.db.forWorkspace(params.workspaceId);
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
    state: {
      ...state,
      pages: site.pages,
      siteThin: site.thinReason,
      focus: {
        companyName: company.name ?? company.domain,
        signals: version.signals.values,
        keywords: version.keywords.values,
        pains: version.pains.values,
        disqualifiers: version.disqualifiers.values,
        mustHaves: version.mustHaves?.values ?? [],
      },
    },
  };
});

export const extractStep = charged("extract", async (context, state) => {
  const { research, params } = context;
  if (state.siteThin !== null || state.focus === null) return { kind: "continue", state };
  const { sources, pages } = await sourcePages(research.site.cache, state.pages);
  if (sources.length === 0)
    return { kind: "continue", state: { ...state, pages, siteThin: "unreachable" } };
  const outcome = await extract(research.runner, params, state.focus, sources, pages);
  if (outcome.kind === "model_failed") {
    research.logger.warn("research extraction failed", { runId: params.runId, code: outcome.code });
    return end(await endRun(context, "model_failed"));
  }
  return {
    kind: "continue",
    state: { ...state, pages: outcome.extraction.pages, extraction: outcome.extraction },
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

export const scoreFitStep = charged("score fit", async (context, state) => {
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

export const findContactsStep = charged("find contacts", async (context, state) => {
  await findContactsInRun(
    context.research,
    context.params,
    state.extraction?.pages ?? state.pages,
    state.agent?.people ?? [],
    state.agent?.timeZone ?? null,
  );
  return { kind: "continue", state };
});

const writeAngles: StepWork = async (context, state, brief) => {
  const { extraction } = state;
  await writeAnglesInRun(context.research, context.params, {
    run: brief.run,
    thin: (state.siteThin ?? extraction?.thinReason ?? null) !== null,
    brief: extraction?.brief ?? null,
    evidence: extraction?.evidence ?? [],
  });
  return { kind: "continue", state };
};
const writeAnglesHere = charged("write angles", writeAngles, "always");
export const writeAnglesStep: ResearchStep<StepContext> = {
  name: writeAnglesHere.name,
  async run(context, state) {
    const { research, params } = context;
    const workspace = research.runtime.db.forWorkspace(params.workspaceId);
    // Agents write them once the research is saved (CR-185).
    if (await agentsDo(workspace, WRITE_FIRST_EMAIL)) return { kind: "continue", state };
    return await writeAnglesHere.run(context, state);
  },
};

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
  askAgentStep,
  extractStep,
  detectSignalsStep,
  scoreFitStep,
  findContactsStep,
  writeAnglesStep,
  saveStep,
];

/** The steps after an agent did the research (CR-185): its answers in place of the pages and the model. */
export const STEPS_AFTER_AGENT: readonly ResearchStep<StepContext>[] = [
  readAnswersStep,
  detectSignalsStep,
  scoreFitStep,
  findContactsStep,
  writeAnglesStep,
  saveStep,
];
