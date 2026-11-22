/**
 * The research Workflows (`ResearchWorkflow`, one instance per run, its id
 * the run's `cor_` id): starting one, and stopping one whose workspace was
 * archived. The brief is the truth: a stop that is lost only means the run
 * notices at its next step, before it reads or writes anything more.
 */
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { ResearchRunParams } from "./params.ts";

export interface ResearchRuns {
  start(params: ResearchRunParams): Promise<void>;
  /** Ends the run's Workflow; one that has finished is left alone. */
  stop(runId: string): Promise<void>;
}

/** The runs on the Worker's `RESEARCH_WORKFLOW` binding. */
export function workflowResearchRuns(
  binding: Workflow<ResearchRunParams>,
  logger: Logger,
): ResearchRuns {
  return Object.freeze({
    async start(params: ResearchRunParams) {
      await binding.create({ id: params.runId, params });
    },
    async stop(runId: string) {
      try {
        const instance = await binding.get(runId);
        await instance.terminate();
      } catch (error) {
        const { code } = toAppError(error);
        logger.info("research workflow not stopped", { runId, code });
      }
    },
  });
}
