// CR-179: how each run of a research request ended is saved on the request
// when the run's event arrives, so companies researched again later still
// show how this request went. Requests from before it have nothing saved:
// one whose run was replaced says so instead of failing, and a run that
// never started is still a failure.
import { RESEARCH_BATCH_CONCURRENCY } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { eq, researchBatches, researchBriefs } from "@ce/db";
import { describe, expect, it } from "vitest";
import { deliver, finish, read, setUp, startsIn } from "./fixtures/research.ts";
import { clock, db, send, useRecordedWorkflows, useReview } from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

/** A request for `count` companies with its first runs started. */
async function requested(count: number) {
  const s = await setUp(count);
  expect((await send("POST", s.path, s.as, {})).status).toBe(202);
  await deliver(s.workspaceId, "research.batch_requested");
  const outcomes = async () => {
    const { batch } = await read(s.path, s.as);
    return Object.fromEntries(
      (batch?.items ?? []).map((item) => [item.companyId, [item.outcome, item.reason]]),
    );
  };
  return { ...s, runs: startsIn(s.workspaceId), outcomes };
}

/** Another run of the persona took over each company's brief. */
async function researchedAgain(workspaceId: Id<"ws">) {
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  const briefs = await workspace.select(researchBriefs);
  for (const brief of briefs)
    await data.batch([
      workspace.update(
        researchBriefs,
        { runId: newId("cor"), status: "completed", startedAt: clock.now() },
        eq(researchBriefs.companyId, brief.companyId),
      ),
    ]);
}

/** Takes the saved endings off the request, as one made before CR-179. */
async function asBefore(workspaceId: Id<"ws">) {
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  const [batch] = await workspace.select(researchBatches);
  if (batch === undefined) throw new Error("no batch");
  const items = batch.items.map(({ companyId, state, runId, reason }) => ({
    companyId,
    state,
    runId,
    reason,
  }));
  await data.batch([
    workspace.update(researchBatches, { items }, eq(researchBatches.id, batch.id)),
  ]);
}

describe("how a request's research ended", () => {
  it("CR-179 a finished request keeps each company's outcome and reason once it is researched again", async () => {
    const s = await requested(2);
    const [read1, failed] = s.runs;
    if (read1 === undefined || failed === undefined) throw new Error("no runs");
    await finish(s.workspaceId, read1, { status: "completed" });
    await finish(s.workspaceId, failed, { status: "failed", reason: "model_failed" });
    const expected = {
      [read1.companyId]: ["researched", null],
      [failed.companyId]: ["failed", "model_failed"],
    };
    expect(await s.outcomes()).toEqual(expected);
    await researchedAgain(s.workspaceId);
    expect(await s.outcomes()).toEqual(expected);
    expect((await read(s.path, s.as)).batch).toMatchObject({
      status: "finished",
      counts: { researched: 1, failed: 1, replaced: 0 },
    });
  });

  it("CR-179 a run that ends after the request was stopped is saved too, and starts nothing more", async () => {
    const s = await requested(RESEARCH_BATCH_CONCURRENCY + 1);
    expect((await send("POST", `${s.path}/stop`, s.as)).status).toBe(200);
    const [run] = s.runs;
    if (run === undefined) throw new Error("no run");
    await finish(s.workspaceId, run, { status: "completed" });
    await researchedAgain(s.workspaceId);
    expect((await s.outcomes())[run.companyId]).toEqual(["researched", null]);
    expect(startsIn(s.workspaceId)).toHaveLength(RESEARCH_BATCH_CONCURRENCY);
  });

  it("CR-179 a request from before it says researched again, not failed; a run that never started still failed", async () => {
    const s = await requested(1);
    const [run] = s.runs;
    if (run === undefined) throw new Error("no run");
    await finish(s.workspaceId, run, { status: "completed" });
    await asBefore(s.workspaceId);
    expect(await s.outcomes()).toEqual({ [run.companyId]: ["researched", null] });
    await researchedAgain(s.workspaceId);
    expect(await s.outcomes()).toEqual({ [run.companyId]: ["replaced", null] });
    const data = db();
    const workspace = data.forWorkspace(s.workspaceId);
    await data.batch([
      workspace.delete(researchBriefs, eq(researchBriefs.companyId, run.companyId)),
    ]);
    expect(await s.outcomes()).toEqual({ [run.companyId]: ["failed", "not_started"] });
  });

  it("CR-185 a company handed to an agent leaves room for the next, and counts once it is researched", async () => {
    const s = await requested(RESEARCH_BATCH_CONCURRENCY + 1);
    const [first] = s.runs;
    if (first === undefined) throw new Error("no run");
    await finish(s.workspaceId, first, { status: "waiting" });
    const runs = startsIn(s.workspaceId);
    expect(runs).toHaveLength(RESEARCH_BATCH_CONCURRENCY + 1);
    expect((await s.outcomes())[first.companyId]).toEqual(["waiting", null]);
    for (const run of runs.slice(1)) await finish(s.workspaceId, run, { status: "waiting" });
    expect((await read(s.path, s.as)).batch).toMatchObject({
      status: "finished",
      counts: { waiting: RESEARCH_BATCH_CONCURRENCY + 1, running: 0 },
    });
    await finish(s.workspaceId, first, { status: "completed" });
    expect((await s.outcomes())[first.companyId]).toEqual(["researched", null]);
  });
});
