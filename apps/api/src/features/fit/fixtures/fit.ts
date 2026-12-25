/**
 * Fit scoring's Workers test harness, on research's (the fake web, the fake
 * clock and provisioned workspaces) and the tasks': companies as an import
 * adds them, with what it named about them, a research run driven through
 * the ResearchWorkflow with an agent that fills in the form, and the
 * company's fit row and events. No real host is reached. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { asc, companies, eq, fitScores, outboxEvents } from "@ce/db";
import {
  db,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
} from "../../../workflows/research/fixtures/research.ts";

export {
  clock,
  db,
  member,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
  send,
  web,
} from "../../../workflows/research/fixtures/research.ts";
export {
  doResearch,
  researched,
  TURNED_AWAY,
  useResearchTasks as useResearch,
} from "../../tasks/fixtures/research.ts";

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
