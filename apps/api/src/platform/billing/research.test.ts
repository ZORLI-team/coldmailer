// T-064: a research run in hosted mode (AC-F050-1; CR-051, CR-072), on the
// Worker's own ResearchWorkflow with the fake web and the fake BuildBase's
// credits: the step that reads pages holds credits first and settles at the
// Browser Run time it used; without credits the run stops as `no_credits`
// before any page is read.
import { newId } from "@ce/core/ids";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
  researchOf,
  starter,
  useResearch,
  web,
} from "../../workflows/research/fixtures/research.ts";
import { startResearch } from "../../workflows/research/start.ts";
import { useHostedBilling } from "./fixtures/hosted.ts";

useResearch();
const hosted = useHostedBilling();

async function researched(domain: string) {
  const { workspaceId } = await provisionedWorkspace();
  const companyId = await companyIn(workspaceId, domain);
  const persona = await personaIn(workspaceId);
  const params = await startResearch(starter(), {
    workspaceId,
    companyId,
    personaId: persona.id,
    actor: persona.actor,
    correlationId: newId("cor"),
  });
  const instance = await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, params.runId);
  await instance.waitForStatus("complete");
  return { workspaceId, companyId, params, output: await instance.getOutput() };
}

describe("research in hosted mode", () => {
  it("AC-F050-1 CR-186 only reading pages holds credits, and pages read with no browser cost none", async () => {
    const t = hosted();
    t.credits(500);
    const domain = northwindDomain();
    northwindSite(domain);
    const { params, output } = await researched(domain);
    expect(output).toEqual({ status: "waiting", reason: null });
    // Reading pages with the Worker's fetch asks no browser: given back whole.
    expect(t.holds()).toEqual([
      {
        key: `research:${params.runId}:read pages`,
        amount: 10,
        status: "released",
        settled: undefined,
      },
    ]);
    expect(t.fake.state.credits.get(t.buildBaseId)).toMatchObject({ available: 500, held: 0 });
  });

  it("AC-F050-1 without credits the run stops as no_credits before any page is read", async () => {
    const t = hosted();
    t.credits(5);
    const domain = northwindDomain();
    northwindSite(domain);
    const { workspaceId, companyId, params, output } = await researched(domain);
    expect(output).toEqual({ status: "stopped", reason: "no_credits" });
    expect(web.pathsAsked(domain)).toEqual([]);
    expect(t.holds()).toEqual([]);
    const { brief, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({ status: "stopped", failureReason: "no_credits" });
    expect(events.map((event) => [event.type, event.payload["reason"]])).toEqual([
      ["research.started", undefined],
      ["research.failed", "no_credits"],
    ]);
    expect(events[1]?.payload).toMatchObject({ runId: params.runId });
  });
});
