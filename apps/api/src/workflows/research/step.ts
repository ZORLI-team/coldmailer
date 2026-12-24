/**
 * What every step of a research run stands on (F-037): it runs only while
 * the workspace is active and the company's brief still names the run, and
 * one that uses a model or Browser Run is charged in hosted mode (F-050).
 */
import { BILLING_RESEARCH_STEP_CREDITS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { commitAndDispatch } from "../../events/publish.ts";
import { BILLING_ERRORS, workerBilling, type Charge } from "../../platform/billing/index.ts";
import { isWorkspaceActive } from "../../platform/provisioning/index.ts";
import type { ResearchContext } from "./deps.ts";
import { researchEvent, type FailureReason } from "./events.ts";
import type { ResearchRunParams } from "./params.ts";
import type { ResearchState, ResearchStep, RunOutcome, StepAnswer } from "./run.ts";
import { briefOf, endQuery, isRunning, type BriefRow } from "./store.ts";

export interface StepContext {
  readonly research: ResearchContext;
  readonly params: ResearchRunParams;
}

/** Ends the run without a brief, recording why, if the brief still names it. */
export async function endRun(
  { research, params }: StepContext,
  reason: FailureReason,
  status: "failed" | "stopped" = "failed",
): Promise<RunOutcome> {
  const { runtime, logger } = research;
  const workspace = runtime.db.forWorkspace(params.workspaceId);
  if (isRunning(await briefOf(workspace, params.companyId, params.personaId), params.runId)) {
    await commitAndDispatch(
      runtime,
      workspace.unitOfWork().add(endQuery(workspace, params, status, reason, runtime.now())),
      [researchEvent(runtime, "research.failed", params, { reason })],
      logger,
    );
    logger.info("research ended", { runId: params.runId, status, reason });
  }
  return { status, reason };
}

export const end = (outcome: RunOutcome): StepAnswer => ({ kind: "end", outcome });

export type StepWork = (
  context: StepContext,
  state: ResearchState,
  brief: BriefRow,
) => Promise<StepAnswer>;

/** A step that runs only while the workspace is active and the brief names this run. */
export function guarded(name: string, run: StepWork): ResearchStep<StepContext> {
  return {
    name,
    async run(context, state) {
      const { runtime } = context.research;
      const { params } = context;
      if (!(await isWorkspaceActive(runtime.db, params.workspaceId)))
        return end(await endRun(context, "workspace_archived", "stopped"));
      const brief = await briefOf(
        runtime.db.forWorkspace(params.workspaceId),
        params.companyId,
        params.personaId,
      );
      if (!isRunning(brief, params.runId)) return end({ status: "stopped", reason: "superseded" });
      return await run(context, state, brief);
    },
  };
}

/** The research context with its model runner and Browser Run metered for the charge. */
function metered(research: ResearchContext, charge: Charge): ResearchContext {
  const { site } = research;
  const browser = site.browser === null ? null : charge.browser(site.browser);
  return { ...research, runner: charge.runner(research.runner), site: { ...site, browser } };
}

/**
 * A guarded step whose work is charged to the workspace's credits (hosted
 * mode). After an agent did the research (CR-185) only a step that still
 * asks a model needs credits (`always`).
 */
export function charged(
  name: string,
  run: StepWork,
  needed: "always" | "without_agent" = "without_agent",
): ResearchStep<StepContext> {
  return guarded(name, async (context, state, brief) => {
    const { params } = context;
    if (needed === "without_agent" && state.agent != null) return await run(context, state, brief);
    const work = {
      key: `research:${params.runId}:${name}`,
      credits: BILLING_RESEARCH_STEP_CREDITS,
      description: `Research: ${name}`,
    };
    try {
      return await workerBilling().charge(params.workspaceId, work, (charge) =>
        run({ ...context, research: metered(context.research, charge) }, state, brief),
      );
    } catch (error) {
      if (isAppError(error) && error.code === BILLING_ERRORS.insufficientCredits.code)
        return end(await endRun(context, "no_credits", "stopped"));
      throw error;
    }
  });
}
