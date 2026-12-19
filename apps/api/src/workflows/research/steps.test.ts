// T-048: every step first checks that the workspace is still active and the
// brief still names the run (AC-F012-2, CR-027); starting is refused for an
// archived workspace, an unknown company or persona, and a company that is
// being researched already.
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { researchContextOn } from "./deps.ts";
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
} from "./fixtures/research.ts";
import type { ResearchRunParams } from "./params.ts";
import { EMPTY_STATE } from "./run.ts";
import type { ResearchRuns } from "./runs.ts";
import { startResearch } from "./start.ts";
import { readPagesStep, type StepContext } from "./steps.ts";

useResearch();

/** Runs are recorded, not started, so each step can be driven by hand. */
function recordingRuns(fail = false, alive = true) {
  const started: ResearchRunParams[] = [];
  const runs: ResearchRuns = {
    start: (params) => {
      if (fail) return Promise.reject(new Error("Workflows unavailable"));
      started.push(params);
      return Promise.resolve();
    },
    stop: () => Promise.resolve(),
    isRunning: () => Promise.resolve(alive),
  };
  return { started, runs };
}

async function setUp() {
  const domain = northwindDomain();
  const { workspaceId, archive } = await provisionedWorkspace();
  const companyId = await companyIn(workspaceId, domain);
  const persona = await personaIn(workspaceId);
  const input = {
    workspaceId,
    companyId,
    personaId: persona.id,
    actor: persona.actor,
    correlationId: newId("cor"),
  };
  return { domain, workspaceId, companyId, persona, archive, input };
}

const contextOf = (params: ResearchRunParams): StepContext => ({
  research: researchContextOn(env, params),
  params,
});

describe("research steps and starts", () => {
  it("AC-F012-2 a step of an archived workspace's run stops it, records why and reads nothing", async () => {
    const { domain, workspaceId, companyId, archive, input } = await setUp();
    northwindSite(domain);
    const { started, runs } = recordingRuns();
    const params = await startResearch({ ...starter(), runs }, input);
    expect(started).toEqual([params]);
    await archive();
    const answer = await readPagesStep.run(contextOf(params), EMPTY_STATE);
    expect(answer).toEqual({
      kind: "end",
      outcome: { status: "stopped", reason: "workspace_archived" },
    });
    expect(web.requested).toEqual([]);
    const { brief, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({ status: "stopped", failureReason: "workspace_archived" });
    expect(events.map((event) => [event.type, event.payload["reason"]])).toEqual([
      ["research.started", undefined],
      ["research.failed", "workspace_archived"],
    ]);
  });

  it("CR-139 a brief left running by a Workflow that died does not block a new run", async () => {
    const { input, workspaceId, companyId } = await setUp();
    const first = await startResearch({ ...starter(), runs: recordingRuns().runs }, input);
    const { runs, started } = recordingRuns(false, false);
    const second = await startResearch({ ...starter(), runs }, input);
    expect(started.map((params) => params.runId)).toEqual([second.runId]);
    expect(second.runId).not.toBe(first.runId);
    expect((await researchOf(workspaceId, companyId)).brief).toMatchObject({
      status: "running",
      runId: second.runId,
    });
  });

  it("a run the brief no longer names stops without writing; a second start waits for the first", async () => {
    const { input, workspaceId, companyId } = await setUp();
    const { runs } = recordingRuns();
    const first = await startResearch({ ...starter(), runs }, input);
    await expect(startResearch({ ...starter(), runs }, input)).rejects.toMatchObject({
      code: "research.already_running",
    });
    const stale = { ...first, runId: newId("cor") };
    expect(await readPagesStep.run(contextOf(stale), EMPTY_STATE)).toEqual({
      kind: "end",
      outcome: { status: "stopped", reason: "superseded" },
    });
    expect((await researchOf(workspaceId, companyId)).brief).toMatchObject({
      status: "running",
      runId: first.runId,
    });
  });

  it("refuses an archived workspace, an unknown company or persona version; a Workflow that cannot start fails the run", async () => {
    const { input, archive, workspaceId, companyId } = await setUp();
    const { runs } = recordingRuns();
    const start = (changes: object) =>
      startResearch({ ...starter(), runs }, { ...input, ...changes });
    await expect(start({ companyId: newId("co") })).rejects.toMatchObject({
      code: "research.company_not_found",
    });
    await expect(start({ personaId: newId("prs") })).rejects.toMatchObject({
      code: "research.persona_not_found",
    });
    await expect(start({ personaVersion: 9 })).rejects.toMatchObject({
      code: "research.persona_not_found",
    });
    const broken = recordingRuns(true);
    await expect(startResearch({ ...starter(), runs: broken.runs }, input)).rejects.toMatchObject({
      code: "research.not_started",
    });
    const { brief, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({ status: "failed", failureReason: "not_started" });
    expect(events.at(-1)?.payload["reason"]).toBe("not_started");
    await archive();
    await expect(start({})).rejects.toMatchObject({ code: "research.workspace_inactive" });
  });
});
