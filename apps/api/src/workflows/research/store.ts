/**
 * The research rows (F-037): the company's brief, rewritten by each run,
 * and the evidence each run keeps. Each change is committed with its event
 * in one batch (CL-ARCH-06), and applies only while the brief still names
 * the run and the run is `running`, so a stopped or superseded run never
 * writes over a newer one.
 */
import {
  and,
  asc,
  eq,
  evidence,
  researchBriefs,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { Extraction } from "./extract/extract.ts";
import type { FailureReason, ThinReason } from "./events.ts";
import type { ResearchRunParams } from "./params.ts";

export type BriefRow = Row<typeof researchBriefs>;
export type EvidenceRow = Row<typeof evidence>;

export async function briefOf(
  workspace: ScopedRepository,
  companyId: string,
): Promise<BriefRow | null> {
  const [row] = await workspace.select(researchBriefs, {
    where: eq(researchBriefs.companyId, companyId),
    limit: 1,
  });
  return row ?? null;
}

/** True while the brief names this run and the run has not ended. */
export function isRunning(brief: BriefRow | null, runId: string): brief is BriefRow {
  return brief !== null && brief.runId === runId && brief.status === "running";
}

function ofRun(params: ResearchRunParams) {
  return and(
    eq(researchBriefs.companyId, params.companyId),
    eq(researchBriefs.runId, params.runId),
    eq(researchBriefs.status, "running"),
  );
}

/** The brief as a new run starts it: the old brief stays until this run saves its own. */
export function startQuery(
  workspace: ScopedRepository,
  existing: BriefRow | null,
  params: ResearchRunParams,
  now: number,
): ScopedQuery<unknown> {
  const run = {
    run: (existing?.run ?? 0) + 1,
    runId: params.runId,
    personaId: params.personaId,
    personaVersion: params.personaVersion,
    status: "running" as const,
    failureReason: null,
    startedBy: params.actor,
    startedAt: now,
    finishedAt: null,
  };
  if (existing !== null)
    return workspace.update(researchBriefs, run, eq(researchBriefs.companyId, params.companyId));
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

/** The brief of a run that ended without one (failed, or stopped with its workspace). */
export function endQuery(
  workspace: ScopedRepository,
  params: { readonly companyId: string; readonly runId: string },
  status: "failed" | "stopped",
  reason: FailureReason,
  now: number,
): ScopedQuery<unknown> {
  return workspace.update(
    researchBriefs,
    { status, failureReason: reason, finishedAt: now },
    and(
      eq(researchBriefs.companyId, params.companyId),
      eq(researchBriefs.runId, params.runId),
      eq(researchBriefs.status, "running"),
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

/** The workspace's runs that have not ended. */
export async function runningBriefs(workspace: ScopedRepository): Promise<BriefRow[]> {
  return await workspace.select(researchBriefs, { where: eq(researchBriefs.status, "running") });
}
