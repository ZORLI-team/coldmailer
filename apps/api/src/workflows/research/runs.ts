/**
 * The research Workflows (`ResearchWorkflow`, one instance per run, its id
 * the run's `cor_` id): starting one, and stopping one whose workspace was
 * archived. The brief is the truth: a stop that is lost only means the run
 * notices at its next step, before it reads or writes anything more. A
 * brief left `running` by a Workflow that died is told by `isRunning`, so a
 * new run may start (CR-139).
 */
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { ResearchRunParams } from "./params.ts";

export interface ResearchRuns {
  start(params: ResearchRunParams): Promise<void>;
  /** Ends the run's Workflow; one that has finished is left alone. */
  stop(runId: string): Promise<void>;
  /** Whether the run's Workflow may still write its brief: false once it ended or is gone. */
  isRunning(runId: string): Promise<boolean>;
}

/** Workflow states in which the run may still write. */
const ALIVE = new Set(["queued", "running", "paused", "waiting", "waitingForPause"]);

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
    async isRunning(runId: string) {
      try {
        const { status } = await (await binding.get(runId)).status();
        return ALIVE.has(status);
      } catch (error) {
        const { code } = toAppError(error);
        logger.info("research workflow not found", { runId, code });
        return false;
      }
    },
  });
}
