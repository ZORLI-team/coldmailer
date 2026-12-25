/**
 * Contact finding as a step of the research run (F-039; the `find
 * contacts` step in `workflows/research/steps.ts`, after `score fit` and
 * before `save`): the run's saved pages, read from research's R2 cache. A
 * company fit scoring rejected in this run is left alone.
 */
import type { ResearchPage } from "@ce/db";
import type { ResearchContext } from "../../workflows/research/deps.ts";
import type { ResearchRunParams } from "../../workflows/research/params.ts";
import type { NamedPerson } from "../tasks/research/people.ts";
import { fitOf } from "../fit/index.ts";
import { contactsResolver } from "./context.ts";
import { findContacts, type FindSummary } from "./find/find.ts";

export async function findContactsInRun(
  research: ResearchContext,
  params: ResearchRunParams,
  pages: readonly ResearchPage[],
  /** People an agent named, each found on the page given for them (CR-185). */
  named: readonly NamedPerson[] = [],
  /** The time zone the people work in, when the agent found it (CR-186). */
  timeZone: string | null = null,
): Promise<FindSummary | null> {
  const { runtime, logger } = research;
  const fit = await fitOf(
    runtime.db.forWorkspace(params.workspaceId),
    params.companyId,
    params.personaId,
  );
  if (fit?.runId === params.runId && fit.status === "rejected") {
    logger.info("contacts not looked for: fit rejected", { runId: params.runId });
    return null;
  }
  return await findContacts(
    {
      runtime,
      logger,
      pages: research.site.cache,
      resolver: await contactsResolver(runtime, logger),
    },
    {
      workspaceId: params.workspaceId,
      companyId: params.companyId,
      personaId: params.personaId,
      personaVersion: params.personaVersion,
      runId: params.runId,
      actor: params.actor,
      timeZone,
    },
    pages,
    named,
  );
}
