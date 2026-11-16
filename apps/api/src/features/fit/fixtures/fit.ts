/**
 * Fit scoring's Workers test harness, on research's (the fake web, the
 * fake model server behind a fake Workers AI binding, the fake clock and
 * provisioned workspaces): companies as an import adds them, with what it
 * named about them, a research run driven through the ResearchWorkflow, and
 * the company's fit row and events. No real host or model is reached. Fake
 * values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { asc, companies, eq, fitScores, outboxEvents } from "@ce/db";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import {
  db,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
  starter,
} from "../../../workflows/research/fixtures/research.ts";
import { startResearch } from "../../../workflows/research/start.ts";

export {
  clock,
  db,
  extraction,
  member,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
  send,
  server,
  useResearch,
  web,
} from "../../../workflows/research/fixtures/research.ts";

export interface Imported {
  readonly employees?: number | null;
  readonly location?: string | null;
  readonly industry?: string | null;
}

/** A company of the workspace, as an import adds it, with what the import named. */
export async function importedCompany(
  workspaceId: Id<"ws">,
  domain: string,
  imported: Imported = {},
): Promise<Id<"co">> {
  const id = newId("co");
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).insert(companies, {
      id,
      name: "Northwind Studio",
      domain,
      employees: imported.employees ?? null,
      industry: imported.industry ?? null,
      location: imported.location ?? null,
      status: "new",
      source: "csv",
      importId: null,
      addedBy: "test",
    }),
  ]);
  return id;
}

/** A provisioned workspace with the demo persona and Northwind's site, ready to research. */
export async function researchSetUp(imported: Imported = {}, pages?: string[]) {
  const domain = northwindDomain();
  northwindSite(domain);
  const { workspaceId } = await provisionedWorkspace();
  const companyId = await importedCompany(workspaceId, domain, imported);
  const persona = await personaIn(workspaceId, pages);
  return { domain, workspaceId, companyId, persona };
}

/** Runs one research run of the company to its end; answers its output and run id. */
export async function researched(setUp: Awaited<ReturnType<typeof researchSetUp>>) {
  const params = await startResearch(starter(), {
    workspaceId: setUp.workspaceId,
    companyId: setUp.companyId,
    personaId: setUp.persona.id,
    actor: setUp.persona.actor,
    correlationId: newId("cor"),
  });
  const instance = await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, params.runId);
  await instance.waitForStatus("complete");
  return { params, output: await instance.getOutput() };
}

/** The company's fit row and its `company.scored` events, oldest first. */
export async function fitRecordOf(workspaceId: Id<"ws">, companyId: Id<"co">) {
  const workspace = db().forWorkspace(workspaceId);
  const [row] = await workspace.select(fitScores, { where: eq(fitScores.companyId, companyId) });
  const events = (
    await workspace.select(outboxEvents, {
      where: eq(outboxEvents.subject, `company:${companyId}`),
      orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)],
    })
  )
    .filter((event) => event.type === "company.scored")
    .map((event) => ({
      payload: event.payload as Record<string, unknown>,
      actor: event.actor,
      correlationId: event.correlationId,
    }));
  return { row: row ?? null, events };
}

/** What the model answers for fit: a score and a one-line reason. */
export function fitAnswer(
  score: number,
  reason = "Agency on monthly retainers, hiring billing.",
): {
  score: number;
  reason: string;
} {
  return { score, reason };
}
