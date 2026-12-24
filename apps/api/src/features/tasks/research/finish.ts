/**
 * What happens to a company's research when its task ends (CR-185). Done, or
 * turned down by a person: a second instance of the run's Workflow goes on
 * from the answers. Cancelled: the run ends without a brief, so the company
 * can be researched again.
 */
import type { Id } from "@ce/core/ids";
import { commitAndDispatch } from "../../../events/publish.ts";
import { researchEvent } from "../../../workflows/research/events.ts";
import type { ResearchRunParams } from "../../../workflows/research/params.ts";
import type { ResearchRuns } from "../../../workflows/research/runs.ts";
import { endWaitingQuery } from "../../../workflows/research/store.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { briefOfTask, type Brief } from "./asks.ts";

/** The run as it was started, from its brief: what it goes on with. */
export function paramsOf(context: Pick<TaskContext, "workspaceId">, brief: Brief) {
  return {
    workspaceId: context.workspaceId,
    companyId: brief.companyId as Id<"co">,
    personaId: brief.personaId as Id<"prs">,
    personaVersion: brief.personaVersion,
    runId: brief.runId as Id<"cor">,
    actor: brief.startedBy,
    correlationId: brief.handedOver?.correlationId ?? brief.runId,
  } satisfies ResearchRunParams;
}

export async function researchEnded(
  context: TaskContext,
  runs: ResearchRuns,
  task: TaskRow,
): Promise<void> {
  const brief = await briefOfTask(context, task);
  if (brief === null || brief.handedOver === null) return;
  const params = paramsOf(context, brief);
  const { repository, runtime, logger } = context;
  if (task.status === "done" || task.status === "failed") {
    // One that cannot start is an error the queue tries again.
    await runs.start({ ...params, finish: task.version });
    return;
  }
  if (task.status !== "cancelled" || brief.status !== "waiting") return;
  await commitAndDispatch(
    runtime,
    repository.unitOfWork().add(endWaitingQuery(repository, params, runtime.now())),
    [researchEvent(runtime, "research.failed", params, { reason: "task_cancelled" })],
    logger,
  );
}
