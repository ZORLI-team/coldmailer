// T-064: a research run in hosted mode (AC-F050-1; CR-051, CR-072), on the
// Worker's own ResearchWorkflow with the fake web, the fake model server
// behind a fake Workers AI binding and the fake BuildBase's credits: each
// step that reads pages or asks a model holds credits first and settles at
// what it used; without credits the run stops as `no_credits` before any
// page is read or model asked.
import { newId } from "@ce/core/ids";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  extraction,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
  researchOf,
  server,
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
  it("AC-F050-1 holds credits before each step and settles at the Workers AI tokens it used", async () => {
    const t = hosted();
    t.credits(500);
    const domain = northwindDomain();
    northwindSite(domain);
    server.reply({ content: extraction() });
    const { params, output } = await researched(domain);
    expect(output).toEqual({ status: "completed", reason: null });

    const holds = t.holds();
    const key = (step: string) => `research:${params.runId}:${step}`;
    expect(holds.map((hold) => hold.key)).toEqual([
      key("read pages"),
      key("extract"),
      key("score fit"),
      key("find contacts"),
      key("write angles"),
    ]);
    expect(holds.every((hold) => hold.amount === 10)).toBe(true);
    // Reading pages with the Worker's fetch asks no model and no browser: given back whole.
    expect(holds[0]).toMatchObject({ status: "released" });
    // The extraction asked the Workers AI model: settled at its tokens.
    expect(holds[1]).toMatchObject({ status: "settled" });
    expect(holds[1]?.settled).toBeGreaterThan(0);
    const spent = holds.reduce((sum, hold) => sum + (hold.settled ?? 0), 0);
    expect(t.fake.state.credits.get(t.buildBaseId)).toMatchObject({
      available: 500 - spent,
      held: 0,
    });
  });

  it("AC-F050-1 without credits the run stops as no_credits before any page is read or model asked", async () => {
    const t = hosted();
    t.credits(5);
    const domain = northwindDomain();
    northwindSite(domain);
    const { workspaceId, companyId, params, output } = await researched(domain);
    expect(output).toEqual({ status: "stopped", reason: "no_credits" });
    expect(web.pathsAsked(domain)).toEqual([]);
    expect(server.calls).toEqual([]);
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
