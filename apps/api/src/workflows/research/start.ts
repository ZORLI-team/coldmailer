/**
 * Starting a research run (F-037) for one company and one persona version
 * (its current one unless another is named): only in an active workspace
 * (AC-F012-2), only for a company and persona version that exist, and not
 * while the company has a run going (for any persona). The persona's brief
 * takes the new run and
 * `research.started` is committed with it (CL-ARCH-06); then the run's
 * Workflow starts. A Workflow that cannot start ends the run as failed
 * (`not_started`). Review and calibration (T-052) and campaigns (T-053)
 * start runs with this.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { companies, eq } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { findPersona, versionOf } from "../../features/personas/store.ts";
import { isWorkspaceActive } from "../../platform/provisioning/index.ts";
import { RESEARCH_ERRORS } from "./errors.ts";
import { researchEvent } from "./events.ts";
import type { ResearchRunParams } from "./params.ts";
import type { ResearchRuns } from "./runs.ts";
import { briefsOf, endQuery, startQuery } from "./store.ts";

export interface ResearchStarter {
  readonly runtime: EventRuntime;
  readonly runs: ResearchRuns;
  readonly logger: Logger;
}

export interface StartResearchInput {
  readonly workspaceId: Id<"ws">;
  readonly companyId: Id<"co">;
  readonly personaId: Id<"prs">;
  /** The persona's current version when left out. */
  readonly personaVersion?: number | undefined;
  /** BuildBase user id of who starts it, or null for the system. */
  readonly actor: string | null;
  readonly correlationId: string;
  /** The run's `cor_` id, when the caller recorded it first (research batches, CR-121); else a new one. */
  readonly runId?: Id<"cor"> | undefined;
}

/** Starts a run; answers its parameters (its `runId` names the run and its Workflow). */
export async function startResearch(
  starter: ResearchStarter,
  input: StartResearchInput,
): Promise<ResearchRunParams> {
  const { runtime, runs, logger } = starter;
  if (!(await isWorkspaceActive(runtime.db, input.workspaceId)))
    throw new AppError(RESEARCH_ERRORS.workspaceInactive);
  const workspace = runtime.db.forWorkspace(input.workspaceId);
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, input.companyId),
    limit: 1,
  });
  if (company === undefined) throw new AppError(RESEARCH_ERRORS.companyNotFound);
  const persona = await findPersona(workspace, input.personaId);
  const version = input.personaVersion ?? persona?.version;
  if (
    persona === null ||
    version === undefined ||
    (await versionOf(workspace, persona.id, version)) === null
  )
    throw new AppError(RESEARCH_ERRORS.personaNotFound);
  // One run per company at a time, whichever persona it reads for, so run
  // numbers stay unique; a brief still `running` whose Workflow died does not count (CR-139).
  const briefs = await briefsOf(workspace, input.companyId);
  // One that waits for an agent holds up only its own persona (CR-185).
  if (briefs.some((brief) => brief.status === "waiting" && brief.personaId === input.personaId))
    throw new AppError(RESEARCH_ERRORS.alreadyRunning);
  for (const brief of briefs)
    if (brief.status === "running" && (await runs.isRunning(brief.runId, brief.handedOver?.finish)))
      throw new AppError(RESEARCH_ERRORS.alreadyRunning);
  const existing = briefs.find((brief) => brief.personaId === input.personaId) ?? null;
  const lastRun = Math.max(0, ...briefs.map((brief) => brief.run));
  const params: ResearchRunParams = {
    workspaceId: input.workspaceId,
    companyId: input.companyId,
    personaId: input.personaId,
    personaVersion: version,
    runId: input.runId ?? runtime.newId("cor"),
    actor: input.actor,
    correlationId: input.correlationId,
  };
  await commitAndDispatch(
    runtime,
    workspace.unitOfWork().add(startQuery(workspace, existing, lastRun, params, runtime.now())),
    [researchEvent(runtime, "research.started", params)],
    logger,
  );
  try {
    await runs.start(params);
  } catch (error) {
    await commitAndDispatch(
      runtime,
      workspace
        .unitOfWork()
        .add(endQuery(workspace, params, "failed", "not_started", runtime.now())),
      [researchEvent(runtime, "research.failed", params, { reason: "not_started" })],
      logger,
    );
    throw new AppError(RESEARCH_ERRORS.notStarted, { cause: error });
  }
  logger.info("research started", { companyId: params.companyId, runId: params.runId });
  return params;
}
