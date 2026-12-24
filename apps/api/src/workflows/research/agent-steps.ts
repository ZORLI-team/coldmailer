/**
 * The two steps of a run whose research an agent does (CR-185): `ask an
 * agent` ends the first instance once the pages are saved, and `read
 * answers` starts the second one from the task's result (`handover.ts`).
 */
import { RESEARCH_COMPANY } from "@ce/core/tasks";
import { and, companies, eq, isNull, taskAgents, tasks, type ScopedRepository } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { agentsDo } from "../../features/tasks/replies/setting.ts";
import { asksOf, personaOf } from "../../features/tasks/research/asks.ts";
import { companyNameIn, peopleIn, timeZoneIn } from "../../features/tasks/research/people.ts";
import { isWorkspaceActive } from "../../platform/provisioning/index.ts";
import { researchEvent } from "./events.ts";
import { sourcePages } from "./extract/extract.ts";
import { extractionFrom } from "./handover.ts";
import type { ResearchStep } from "./run.ts";
import { end, endRun, guarded, type StepContext } from "./step.ts";
import { briefOf, handOverQuery, resumeQuery } from "./store.ts";

export const askAgentStep = guarded("ask an agent", async (context, state) => {
  const { research, params } = context;
  const { runtime, logger } = research;
  const workspace = runtime.db.forWorkspace(params.workspaceId);
  const go = { kind: "continue", state } as const;
  if (state.siteThin !== null || !(await agentsDo(workspace, RESEARCH_COMPANY))) return go;
  const { sources, pages } = await sourcePages(research.site.cache, state.pages);
  // Nothing to read is thin research, whoever does it.
  if (sources.length === 0) return go;
  await commitAndDispatch(
    runtime,
    workspace
      .unitOfWork()
      .add(handOverQuery(workspace, params, { pages, correlationId: params.correlationId })),
    [researchEvent(runtime, "research.handed_over", params)],
    logger,
  );
  logger.info("research handed over", { runId: params.runId });
  return end({ status: "waiting", reason: null });
});

/** The task of the run, as it ended. */
async function taskOf(workspace: ScopedRepository, runId: string) {
  const [task] = await workspace.select(tasks, { where: eq(tasks.runId, runId), limit: 1 });
  if (task === undefined) return null;
  const [agent] =
    task.lastAgentId === null
      ? []
      : await workspace.select(taskAgents, {
          where: eq(taskAgents.id, task.lastAgentId),
          limit: 1,
        });
  return { task, agent: agent?.name ?? "person" };
}

/** Names a company known only by its domain; never over a name a person or an import gave. */
async function nameCompany(workspace: ScopedRepository, companyId: string, name: string | null) {
  if (name === null) return;
  await workspace
    .unitOfWork()
    .add(
      workspace.update(
        companies,
        { name },
        and(eq(companies.id, companyId), isNull(companies.name)),
      ),
    )
    .commit();
}

export const readAnswersStep: ResearchStep<StepContext> = {
  name: "read answers",
  async run(context, state) {
    const { research, params } = context;
    const { runtime } = research;
    const workspace = runtime.db.forWorkspace(params.workspaceId);
    const brief = await briefOf(workspace, params.companyId, params.personaId);
    if (brief?.runId !== params.runId || brief.handedOver === null)
      return end({ status: "stopped", reason: "superseded" });
    await workspace
      .unitOfWork()
      .add(resumeQuery(workspace, params, brief.handedOver))
      .commit();
    if (!(await isWorkspaceActive(runtime.db, params.workspaceId)))
      return end(await endRun(context, "workspace_archived", "stopped"));
    const [persona, done] = await Promise.all([
      personaOf(workspace, brief),
      taskOf(workspace, params.runId),
    ]);
    if (persona === null || done === null) return end(await endRun(context, "not_found"));
    const { task, agent } = done;
    await nameCompany(workspace, params.companyId, companyNameIn(task.answers));
    const asks = asksOf(persona);
    const turnedDown = task.status === "failed" ? (task.personNote ?? "") : null;
    const { sources, pages } = await sourcePages(research.site.cache, brief.handedOver.pages);
    const extraction = await extractionFrom(
      { asks, answers: task.answers, agent, typeVersion: task.typeVersion, turnedDown },
      sources,
      pages,
      runtime.now(),
    );
    return {
      kind: "continue",
      state: {
        ...state,
        pages,
        extraction,
        agent: {
          people: peopleIn(task.answers),
          timeZone: timeZoneIn(task.answers),
          turnedDown,
        },
      },
    };
  },
};
