/**
 * Contact finding as a step of the research run (F-039; the `find
 * contacts` step in `workflows/research/steps.ts`, after `score fit` and
 * before `save`): the run's saved pages, read from research's R2 cache. A
 * company fit scoring rejected in this run is left alone, so no finder or
 * verifier credit is spent on it. The vault key is the Worker's MASTER_KEY
 * (the tests' own through research's overrides).
 */
import type { ResearchPage } from "@ce/db";
import type { ResearchContext } from "../../workflows/research/deps.ts";
import { workerBindings } from "../../workflows/research/deps.ts";
import { researchOverrides } from "../../workflows/research/overrides.ts";
import type { ResearchRunParams } from "../../workflows/research/params.ts";
import { fitOf } from "../fit/index.ts";
import { contactAccountOf, contactsResolver } from "./context.ts";
import { findContacts, type FindSummary } from "./find/find.ts";

export async function findContactsInRun(
  research: ResearchContext,
  params: ResearchRunParams,
  pages: readonly ResearchPage[],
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
  const masterKey = researchOverrides().masterKey ?? (await workerBindings()).MASTER_KEY;
  return await findContacts(
    {
      runtime,
      logger,
      pages: research.site.cache,
      account: contactAccountOf(runtime, logger, params.workspaceId, masterKey),
      resolver: await contactsResolver(runtime, logger),
    },
    {
      workspaceId: params.workspaceId,
      companyId: params.companyId,
      personaId: params.personaId,
      personaVersion: params.personaVersion,
      runId: params.runId,
      actor: params.actor,
    },
    pages,
  );
}
