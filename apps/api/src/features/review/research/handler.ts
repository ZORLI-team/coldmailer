/**
 * The research batch handler (CR-121), registered in
 * `src/events/handlers/index.ts` on the research topic:
 *
 * - `research.batch_requested`: the batch (the event's own id) starts its
 *   first runs;
 * - `research.completed` and `research.failed`: a run of a running batch
 *   (found by the run's correlation id) ended, so the next company starts;
 *   a run that found no credits (`no_credits`, hosted mode) stops the batch,
 *   and its queued companies are skipped as `no_credits`.
 *
 * Each step is safe to repeat: a claimed company is never started twice and
 * an ended batch is left as it is.
 */
import type { EventEnvelope } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { workerEnv } from "../../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { researchRuntimeOn, workerResearchRuns } from "../../../workflows/research/deps.ts";
import type { ResearchRuns } from "../../../workflows/research/index.ts";
import { advanceBatch, endBatch, type BatchContext } from "./advance.ts";
import { runningBatchOf } from "./store.ts";

export const RESEARCH_BATCH_HANDLER = "review.research_batch";

export interface BatchHandlerDeps {
  runtime(): Promise<EventRuntime>;
  runs(logger: Logger): Promise<ResearchRuns>;
}

const workerDeps: BatchHandlerDeps = Object.freeze({
  runtime: async () => researchRuntimeOn(await workerEnv()),
  runs: workerResearchRuns,
});

function reasonOf(event: EventEnvelope): unknown {
  return event.type === "research.failed" ? event.payload["reason"] : null;
}

export function researchBatchAdvancer(deps: BatchHandlerDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: RESEARCH_BATCH_HANDLER,
    async handle(event: EventEnvelope, handlerContext: HandlerContext) {
      if (event.workspaceId === null) return;
      const workspaceId: Id<"ws"> = event.workspaceId;
      let batchId: string = event.id;
      if (event.type !== "research.batch_requested") {
        const batch = await runningBatchOf(handlerContext.repository, event.correlationId);
        if (batch === null) return;
        batchId = batch.id;
      }
      const runtime = await deps.runtime();
      const context: BatchContext = {
        runtime,
        logger: handlerContext.logger,
        runs: await deps.runs(handlerContext.logger),
      };
      if (reasonOf(event) === "no_credits")
        await endBatch(context, workspaceId, batchId, "no_credits");
      else await advanceBatch(context, workspaceId, batchId);
    },
  } satisfies EventHandler);
}
