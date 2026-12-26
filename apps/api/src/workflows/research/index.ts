/**
 * ResearchWorkflow (F-037): one instance per research run, its id the run's
 * `cor_` id, started by `startResearch` (`start.ts`). It reads the
 * company's pages for the persona version (robots.txt honoured, the R2 page
 * cache, the Worker's `fetch`, Browser Run as the fallback), hands the
 * research to an agent of the workspace (CR-185), keeps only the quotes
 * that appear in the pages, and saves the brief and evidence with
 * `research.completed`; thin research is flagged for review. The steps are
 * in `steps.ts`. Exported from `src/index.ts` and bound as
 * RESEARCH_WORKFLOW in wrangler.jsonc.
 *
 * For the features that follow: `startResearch` starts a run; the drafting
 * `company` source (`source.ts`) reads the brief and ranked evidence; the
 * handlers (`handlers.ts`) stop an archived workspace's runs and tell who
 * started a run when it finishes.
 */
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { researchContextOn, type ResearchBindings } from "./deps.ts";
import { researchRunParamsSchema, type ResearchRunParams } from "./params.ts";
import { runResearch, type RunOutcome, type StepRunner } from "./run.ts";
import { endRun, RESEARCH_STEPS, STEPS_AFTER_AGENT } from "./steps.ts";

export { RESEARCH_ERRORS } from "./errors.ts";
export { researchRunParamsSchema, type ResearchRunParams } from "./params.ts";
export { startResearch, type ResearchStarter, type StartResearchInput } from "./start.ts";
export { workflowResearchRuns, type ResearchRuns } from "./runs.ts";

const [FIRST_RETRY_SECONDS = 1] = RETRY_DELAYS_SECONDS;

/** A step that throws (D1, R2 or a binding unavailable) is retried by the Workflow. */
const STEP_CONFIG = {
  retries: {
    limit: RETRY_DELAYS_SECONDS.length,
    delay: FIRST_RETRY_SECONDS * MS_PER_SECOND,
    backoff: "exponential" as const,
  },
};

/** Workflow steps as the loop's runner. */
export function workflowRunner(step: WorkflowStep): StepRunner {
  return {
    step: (name, run) => step.do(name, STEP_CONFIG, run),
    close: (name, run) => step.do(name, STEP_CONFIG, run),
  };
}

export class ResearchWorkflow extends WorkflowEntrypoint<ResearchBindings, ResearchRunParams> {
  override async run(
    event: Readonly<WorkflowEvent<ResearchRunParams>>,
    step: WorkflowStep,
  ): Promise<RunOutcome> {
    const params = parseWith(researchRunParamsSchema, event.payload, {
      source: "research workflow params",
    });
    const context = { research: researchContextOn(this.env, params), params };
    const steps = params.finish === undefined ? RESEARCH_STEPS : STEPS_AFTER_AGENT;
    return await runResearch(workflowRunner(step), steps, context, (each) => endRun(each, "error"));
  }
}
