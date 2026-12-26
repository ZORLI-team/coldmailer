// CR-233: a research request that goes on with the next companies until none
// waits, in the same batch: none comes twice, and stopping it stops it.
import { RESEARCH_BATCH_CONCURRENCY, RESEARCH_BATCH_MAX_COMPANIES } from "@ce/core/constants";
import { eq, researchBatches } from "@ce/db";
import { describe, expect, it } from "vitest";
import { deliver, finish, read, setUp, startsIn, type Research } from "./fixtures/research.ts";
import { db, eventsOf, send, useRecordedWorkflows, useReview } from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

describe("researching until none waits", () => {
  it("CR-233 asked to go on, it takes the next companies until none waits, and none twice", async () => {
    const s = await setUp(RESEARCH_BATCH_MAX_COMPANIES + 2);
    const asked = await send("POST", s.path, s.as, { untilDone: true });
    const { batch } = await asked.json<Research>();
    expect(batch).toMatchObject({ status: "running", untilDone: true, startedBefore: 0 });
    // All but one of the first companies are done with, so the next ones are near.
    const workspace = db().forWorkspace(s.workspaceId);
    const where = eq(researchBatches.id, batch?.id ?? "");
    const [row] = await workspace.select(researchBatches, { where });
    const items = (row?.items ?? []).map((item, at) =>
      at === 0 ? item : { ...item, state: "skipped" as const, reason: "archived" },
    );
    await workspace.update(researchBatches, { items }, where);
    await deliver(s.workspaceId, "research.batch_requested");
    const [first] = startsIn(s.workspaceId);
    if (first === undefined) throw new Error("nothing started");
    // One that failed still waits for research, but not in this request.
    await finish(s.workspaceId, first, { status: "failed", reason: "not_found" });

    const next = (await read(s.path, s.as)).batch;
    expect(next).toMatchObject({
      id: batch?.id,
      status: "running",
      startedBefore: 1,
      skippedBefore: RESEARCH_BATCH_MAX_COMPANIES - 1,
    });
    const oldest = s.ids.toSorted().slice(0, 2);
    expect(next?.items.map((item) => item.companyId).sort()).toEqual(oldest);
    for (const run of startsIn(s.workspaceId).slice(1))
      await finish(s.workspaceId, run, { status: "completed" });

    expect((await read(s.path, s.as)).batch).toMatchObject({ status: "finished" });
    expect(startsIn(s.workspaceId)).toHaveLength(3);
    const [ended] = await eventsOf(s.workspaceId, "research.batch_finished");
    expect(ended?.payload).toMatchObject({
      started: 3,
      skipped: RESEARCH_BATCH_MAX_COMPANIES - 1,
    });
  });

  it("CR-233 one that goes on stops for good when a person stops it", async () => {
    const s = await setUp(RESEARCH_BATCH_MAX_COMPANIES + 1);
    await send("POST", s.path, s.as, { untilDone: true });
    await deliver(s.workspaceId, "research.batch_requested");
    await send("POST", `${s.path}/stop`, s.as);
    for (const run of startsIn(s.workspaceId))
      await finish(s.workspaceId, run, { status: "completed" });
    expect(startsIn(s.workspaceId)).toHaveLength(RESEARCH_BATCH_CONCURRENCY);
    expect((await read(s.path, s.as)).batch).toMatchObject({
      status: "stopped",
      stopReason: "stopped_by_person",
      startedBefore: 0,
    });
  });
});
