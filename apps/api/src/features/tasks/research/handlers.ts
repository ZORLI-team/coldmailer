/**
 * Research as tasks (CR-185): the event handlers, registered in
 * `src/events/handlers/index.ts`.
 *
 * - `research.handed_over`: a run saved a company's pages: the task to
 *   research it; when none can be added, the run ends, so the company can be
 *   researched again (CR-221);
 * - `task.finished`, `task.failed` and `task.cancelled`: the run goes on
 *   from the answers, or ends.
 *
 * Idempotent: a run has one task, and each end of it starts one instance.
 */
import type { EventEnvelope } from "@ce/core/events";
import { toAppError } from "@ce/core/errors";
import { idSchema } from "@ce/core/ids";
import { RESEARCH_COMPANY } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import { taskContextOf } from "../replies/handlers.ts";

export const RESEARCH_TASK_HANDLERS = Object.freeze({
  asked: "tasks.company_to_research",
  ended: "tasks.research_ended",
});

const handedOver = z.object({ companyId: idSchema("co"), runId: idSchema("cor") });
const aboutTask = z.object({ taskId: idSchema("tsk"), companyId: idSchema("co").nullable() });

export const companyToResearch = (): EventHandler =>
  Object.freeze({
    name: RESEARCH_TASK_HANDLERS.asked,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const run = parseWith(handedOver, event.payload, { source: "research.handed_over payload" });
      const [{ askForResearch }, { endUnasked }] = await Promise.all([
        import("./add.ts"),
        import("./finish.ts"),
      ]);
      const work = await taskContextOf(event, context);
      try {
        if ((await askForResearch(work, run)) !== null) return;
      } catch (error) {
        const { code, kind } = toAppError(error);
        if (kind === "retryable") throw error;
        context.logger.warn("research not asked of an agent", { code });
      }
      await endUnasked(work, run);
    },
  });

export const researchTaskEnded = (): EventHandler =>
  Object.freeze({
    name: RESEARCH_TASK_HANDLERS.ended,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(aboutTask, event.payload, { source: `${event.type} payload` });
      if (payload.companyId === null) return;
      const [{ findTask }, { typeKeyOf }, { researchEnded }, { workerResearchRuns }] =
        await Promise.all([
          import("../change.ts"),
          import("../replies/material.ts"),
          import("./finish.ts"),
          import("../../../workflows/research/deps.ts"),
        ]);
      const work = await taskContextOf(event, context);
      const task = await findTask(work, payload.taskId, null);
      if (task === null || task.runId === null) return;
      if ((await typeKeyOf(work, task)) !== RESEARCH_COMPANY) return;
      await researchEnded(work, await workerResearchRuns(context.logger), task);
    },
  });
