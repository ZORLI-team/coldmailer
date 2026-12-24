/**
 * The research rows (F-037): the company's brief for each persona, rewritten
 * by that persona's runs,
 * and the evidence each run keeps. Each change is committed with its event
 * in one batch (CL-ARCH-06), and applies only while the brief still names
 * the run and the run is `running`, so a stopped or superseded run never
 * writes over a newer one.
 */
import {
  and,
  asc,
  desc,
  eq,
  evidence,
  researchBriefs,
  inArray,
  type ResearchHandover,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { Extraction } from "./extract/extract.ts";
import type { FailureReason, ThinReason } from "./events.ts";
import type { ResearchRunParams } from "./params.ts";

export type BriefRow = Row<typeof researchBriefs>;
export type EvidenceRow = Row<typeof evidence>;

/** The company's brief for one persona, or null before that persona's first run. */
export async function briefOf(
  workspace: ScopedRepository,
  companyId: string,
  personaId: string,
): Promise<BriefRow | null> {
  const [row] = await workspace.select(researchBriefs, {
    where: and(eq(researchBriefs.companyId, companyId), eq(researchBriefs.personaId, personaId)),
    limit: 1,
  });
  return row ?? null;
}

/** All the company's briefs, one per persona researched for, last started first. */
export async function briefsOf(
  workspace: ScopedRepository,
  companyId: string,
): Promise<BriefRow[]> {
  return await workspace.select(researchBriefs, {
    where: eq(researchBriefs.companyId, companyId),
    orderBy: [desc(researchBriefs.startedAt), desc(researchBriefs.run)],
  });
}

/** The company's brief last saved by any persona's run (the one drafts and contacts read). */
export async function latestSavedBrief(
  workspace: ScopedRepository,
  companyId: string,
): Promise<BriefRow | null> {
  const briefs = await briefsOf(workspace, companyId);
  const saved = briefs.filter((brief) => brief.savedRun !== null);
  saved.sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
  return saved[0] ?? null;
}

/** True while the brief names this run and the run has not ended. */
export function isRunning(brief: BriefRow | null, runId: string): brief is BriefRow {
  return brief !== null && brief.runId === runId && brief.status === "running";
}

const named = (params: {
  readonly companyId: string;
  readonly personaId: string;
  readonly runId: string;
}) =>
  and(
    eq(researchBriefs.companyId, params.companyId),
    eq(researchBriefs.personaId, params.personaId),
    eq(researchBriefs.runId, params.runId),
  );

const ofRun = (params: ResearchRunParams) =>
  and(named(params), eq(researchBriefs.status, "running"));

/**
 * The brief as a new run starts it: the persona's old brief stays until this
 * run saves its own. `lastRun` is the highest run number of any of the
 * company's briefs, so evidence (kept by company and run) never collides.
 */
export function startQuery(
  workspace: ScopedRepository,
  existing: BriefRow | null,
  lastRun: number,
  params: ResearchRunParams,
  now: number,
): ScopedQuery<unknown> {
  const run = {
    run: lastRun + 1,
    runId: params.runId,
    personaId: params.personaId,
    personaVersion: params.personaVersion,
    status: "running" as const,
    handedOver: null,
    failureReason: null,
    startedBy: params.actor,
    startedAt: now,
    finishedAt: null,
  };
  if (existing !== null)
    return workspace.update(
      researchBriefs,
      run,
      and(
        eq(researchBriefs.companyId, params.companyId),
        eq(researchBriefs.personaId, params.personaId),
      ),
    );
  return workspace.insert(researchBriefs, {
    ...run,
    companyId: params.companyId,
    savedRun: null,
    thinReason: null,
    needsReview: false,
    brief: null,
    facts: null,
    pages: [],
    model: null,
    provider: null,
    promptVersion: null,
  });
}

export interface SavedRun {
  readonly thinReason: ThinReason | null;
  readonly pages: Extraction["pages"];
  readonly extraction: Extraction | null;
}

/** The brief and evidence a run saves; thin research waits for review (AC-F037-4). */
export function saveQueries(
  workspace: ScopedRepository,
  brief: BriefRow,
  params: ResearchRunParams,
  saved: SavedRun,
  now: number,
): ScopedQuery<unknown>[] {
  const { extraction, thinReason } = saved;
  const thin = thinReason !== null;
  const queries: ScopedQuery<unknown>[] = [
    workspace.update(
      researchBriefs,
      {
        status: thin ? "thin" : "completed",
        savedRun: brief.run,
        thinReason,
        needsReview: thin,
        brief: extraction?.brief ?? null,
        facts: extraction?.facts ?? null,
        pages: [...saved.pages],
        model: extraction?.model ?? null,
        provider: extraction?.provider ?? null,
        promptVersion: extraction?.promptVersion ?? null,
        finishedAt: now,
      },
      ofRun(params),
    ),
    workspace.delete(
      evidence,
      and(eq(evidence.companyId, params.companyId), eq(evidence.run, brief.run)),
    ),
  ];
  const kept = extraction?.evidence ?? [];
  // Many snippets bind more values than one statement takes: as many inserts as needed.
  if (kept.length > 0)
    queries.push(
      ...workspace.insertMany(
        evidence,
        kept.map((item) => ({ ...item, companyId: params.companyId, run: brief.run })),
      ),
    );
  return queries;
}

/** The run waits for an agent's research (CR-185), with the pages the agent reads. */
export function handOverQuery(
  workspace: ScopedRepository,
  params: ResearchRunParams,
  handedOver: ResearchHandover,
): ScopedQuery<unknown> {
  return workspace.update(researchBriefs, { status: "waiting", handedOver }, ofRun(params));
}

/** The run goes on after its task ended, also a second time when the task was reopened. */
export function resumeQuery(
  workspace: ScopedRepository,
  params: ResearchRunParams,
  handedOver: ResearchHandover,
): ScopedQuery<unknown> {
  return workspace.update(
    researchBriefs,
    {
      status: "running",
      failureReason: null,
      handedOver: { ...handedOver, finish: params.finish },
    },
    named(params),
  );
}

/** The brief of a run whose task was cancelled. */
export function endWaitingQuery(
  workspace: ScopedRepository,
  params: ResearchRunParams,
  now: number,
): ScopedQuery<unknown> {
  return workspace.update(
    researchBriefs,
    { status: "stopped", failureReason: "task_cancelled", finishedAt: now },
    and(named(params), eq(researchBriefs.status, "waiting")),
  );
}

/** The brief of a run that ended without one (failed, or stopped with its workspace). */
export function endQuery(
  workspace: ScopedRepository,
  params: { readonly companyId: string; readonly personaId: string; readonly runId: string },
  status: "failed" | "stopped",
  reason: FailureReason,
  now: number,
): ScopedQuery<unknown> {
  return workspace.update(
    researchBriefs,
    { status, failureReason: reason, finishedAt: now },
    and(
      named(params),
      // Archiving the workspace also ends a run that waits for an agent.
      inArray(researchBriefs.status, ["running", "waiting"]),
    ),
  );
}

/** The evidence of one run, best first. */
export async function evidenceOf(
  workspace: ScopedRepository,
  companyId: string,
  run: number,
): Promise<EvidenceRow[]> {
  return await workspace.select(evidence, {
    where: and(eq(evidence.companyId, companyId), eq(evidence.run, run)),
    orderBy: [asc(evidence.rank)],
  });
}

/** The workspace's runs that have not ended, those that wait for an agent too. */
export async function runningBriefs(workspace: ScopedRepository): Promise<BriefRow[]> {
  return await workspace.select(researchBriefs, {
    where: inArray(researchBriefs.status, ["running", "waiting"]),
  });
}
