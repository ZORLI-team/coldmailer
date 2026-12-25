// CR-121: researching a persona's companies beyond calibration. A request
// queues the companies named, or every company still waiting for research
// for the persona's current version (at most RESEARCH_BATCH_MAX_COMPANIES),
// skipping with a reason the ones it may not research; the batch handler
// starts RESEARCH_BATCH_CONCURRENCY runs, and the next one as each ends,
// and stops the batch cleanly when a run finds no credits. Reading needs
// resources.read; asking and stopping offers.update. Recording stand-ins
// for the research Workflows; no model or page is reached.
import { RESEARCH_BATCH_CONCURRENCY, RESEARCH_BATCH_MAX_COMPANIES } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { researchBatches, researchBriefs, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { advanceBatch } from "./research/advance.ts";
import {
  batchContext,
  deliver,
  doNotContact,
  finish,
  read,
  setUp,
  startsIn,
  type Research,
} from "./fixtures/research.ts";
import { Worker } from "../tasks/fixtures/tasks-api.ts";
import {
  companyIn,
  db,
  eventsOf,
  member,
  personaOf,
  researchedIn,
  send,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

describe("researching the rest", () => {
  it("CR-186 an agent that asks for work right after asking for research is told to wait for it", async () => {
    const s = await setUp(1);
    const worker = new Worker(s.as);
    expect(await worker.ask()).toMatchObject({ code: "task.none_ready", next_step: "stop" });
    await send("POST", s.path, s.as, {});
    expect(await worker.ask()).toMatchObject({
      code: "task.none_ready",
      next_step: "wait_and_retry",
    });
  });

  it("CR-121 queues every waiting company, starts RESEARCH_BATCH_CONCURRENCY runs, then one as each ends, until finished", async () => {
    const s = await setUp(RESEARCH_BATCH_CONCURRENCY + 2);
    const before = await read(s.path, s.as);
    expect(before).toMatchObject({ waiting: RESEARCH_BATCH_CONCURRENCY + 2, batch: null });
    const asked = await send("POST", s.path, s.as, {});
    expect(asked.status).toBe(202);
    const body = await asked.json<Research>();
    expect(body.batch).toMatchObject({ status: "running", stopReason: null });
    expect(body.batch?.counts.queued).toBe(RESEARCH_BATCH_CONCURRENCY + 2);
    // The request itself starts nothing; the research queue does.
    expect(startsIn(s.workspaceId)).toHaveLength(0);
    const [requested] = await eventsOf(s.workspaceId, "research.batch_requested");
    expect(requested).toMatchObject({
      actor: s.as.userId,
      subject: `persona:${s.persona.id}`,
      payload: {
        personaId: s.persona.id,
        personaVersion: 1,
        queued: RESEARCH_BATCH_CONCURRENCY + 2,
        skipped: 0,
      },
    });

    await deliver(s.workspaceId, "research.batch_requested");
    const first = startsIn(s.workspaceId);
    expect(first).toHaveLength(RESEARCH_BATCH_CONCURRENCY);
    expect(first.every((run) => run.personaId === s.persona.id && run.actor === s.as.userId)).toBe(
      true,
    );
    expect((await read(s.path, s.as)).batch?.counts).toMatchObject({
      running: RESEARCH_BATCH_CONCURRENCY,
      queued: 2,
    });

    // Moved on again before a run ends, nothing more starts: the batch keeps its pace.
    await advanceBatch(batchContext(), s.workspaceId, body.batch?.id ?? "");
    expect(startsIn(s.workspaceId)).toHaveLength(RESEARCH_BATCH_CONCURRENCY);

    for (const run of first) await finish(s.workspaceId, run, { status: "completed" });
    expect(startsIn(s.workspaceId)).toHaveLength(RESEARCH_BATCH_CONCURRENCY + 2);
    const companiesStarted = new Set(startsIn(s.workspaceId).map((run) => run.companyId));
    expect(companiesStarted.size).toBe(RESEARCH_BATCH_CONCURRENCY + 2);
    for (const run of startsIn(s.workspaceId).slice(RESEARCH_BATCH_CONCURRENCY))
      await finish(s.workspaceId, run, { status: "completed" });

    const after = await read(s.path, s.as);
    expect(after.batch).toMatchObject({ status: "finished", stopReason: null });
    expect(after.batch?.counts).toMatchObject({ researched: RESEARCH_BATCH_CONCURRENCY + 2 });
    expect(after.waiting).toBe(0);
    expect(await eventsOf(s.workspaceId, "research.batch_finished")).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          outcome: "finished",
          reason: null,
          started: RESEARCH_BATCH_CONCURRENCY + 2,
          skipped: 0,
        }) as unknown,
      }),
    ]);
  });

  it("CR-121 queues at most RESEARCH_BATCH_MAX_COMPANIES a request and says more wait", async () => {
    const s = await setUp(RESEARCH_BATCH_MAX_COMPANIES + 1);
    expect(await read(s.path, s.as)).toMatchObject({
      waiting: RESEARCH_BATCH_MAX_COMPANIES,
      waitingMore: true,
    });
    const asked = await send("POST", s.path, s.as, {});
    const body = await asked.json<Research>();
    expect(asked.status).toBe(202);
    expect(body.batch?.items).toHaveLength(RESEARCH_BATCH_MAX_COMPANIES);
    // Newest first: the oldest company waits for the next request.
    expect(body.batch?.items.map((item) => item.companyId)).not.toContain(s.ids.toSorted()[0]);
    const tooMany = Array.from({ length: RESEARCH_BATCH_MAX_COMPANIES + 1 }, () => newId("co"));
    expect((await send("POST", s.path, s.as, { companyIds: tooMany })).status).toBe(400);
  });

  it("CR-121 skips named companies that are unknown, on the do-not-contact list, being researched or researched already", async () => {
    const s = await setUp(2);
    const [fresh, blockedCompany] = s.ids;
    if (fresh === undefined || blockedCompany === undefined) throw new Error("no companies");
    await doNotContact(s.workspaceId, blockedCompany);
    const running = await companyIn(s.workspaceId);
    const other = await personaOf(s.as);
    await send("POST", `/v1/personas/${other.id}/calibration`, s.as);
    const researched = await companyIn(s.workspaceId);
    await researchedIn(s.workspaceId, researched, s.persona.id);
    const unknown = newId("co");
    // The other persona's calibration runs for every company but the last; one of its runs ended.
    const data = db();
    await data.batch([
      data
        .forWorkspace(s.workspaceId)
        .update(researchBriefs, { status: "completed" }, eq(researchBriefs.companyId, fresh)),
    ]);
    const body = await (
      await send("POST", s.path, s.as, {
        companyIds: [fresh, blockedCompany, running, researched, unknown, fresh],
      })
    ).json<Research>();
    const reasons = Object.fromEntries(
      (body.batch?.items ?? []).map((item) => [item.companyId, [item.outcome, item.reason]]),
    );
    expect(reasons).toEqual({
      [fresh]: ["queued", null],
      [blockedCompany]: ["skipped", "do_not_contact"],
      [running]: ["skipped", "running"],
      [researched]: ["skipped", "researched"],
      [unknown]: ["skipped", "not_found"],
    });
    expect((await eventsOf(s.workspaceId, "research.batch_requested"))[0]?.payload).toMatchObject({
      queued: 1,
      skipped: 4,
    });
  });

  it("CR-121 leaves do-not-contact companies and companies with a run going out of the waiting ones; nothing waiting is 422", async () => {
    const s = await setUp(1);
    const [only] = s.ids;
    await doNotContact(s.workspaceId, only ?? "");
    expect(await read(s.path, s.as)).toMatchObject({ waiting: 0 });
    const refused = await send("POST", s.path, s.as, {});
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      error: { code: "research_batch.nothing_to_research" },
    });
    const going = await setUp(1);
    await send("POST", `/v1/personas/${going.persona.id}/calibration`, going.as);
    expect(await read(going.path, going.as)).toMatchObject({ waiting: 0 });
  });

  it("CR-121 one request at a time per persona, until it ends or a person stops it", async () => {
    const s = await setUp(RESEARCH_BATCH_CONCURRENCY + 1);
    expect((await send("POST", s.path, s.as, {})).status).toBe(202);
    const again = await send("POST", s.path, s.as, {});
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { code: "research_batch.running" } });
    await deliver(s.workspaceId, "research.batch_requested");
    const stopped = await send("POST", `${s.path}/stop`, s.as);
    expect(stopped.status).toBe(200);
    const body = await stopped.json<Research>();
    expect(body.batch).toMatchObject({ status: "stopped", stopReason: "stopped_by_person" });
    expect(body.batch?.counts).toMatchObject({
      running: RESEARCH_BATCH_CONCURRENCY,
      skipped: 1,
      queued: 0,
    });
    expect((await send("POST", `${s.path}/stop`, s.as)).status).toBe(404);
    // A run that ends now starts nothing more.
    const [run] = startsIn(s.workspaceId);
    if (run !== undefined) await finish(s.workspaceId, run, { status: "completed" });
    expect(startsIn(s.workspaceId)).toHaveLength(RESEARCH_BATCH_CONCURRENCY);
  });

  it("CR-121 AC-F050-1 a run that finds no credits stops the batch; the rest are skipped as no_credits", async () => {
    const s = await setUp(RESEARCH_BATCH_CONCURRENCY + 2);
    await send("POST", s.path, s.as, {});
    await deliver(s.workspaceId, "research.batch_requested");
    const [first, second] = startsIn(s.workspaceId);
    if (first === undefined || second === undefined) throw new Error("no runs");
    await finish(s.workspaceId, first, { status: "stopped", reason: "no_credits" });
    const body = await read(s.path, s.as);
    expect(body.batch).toMatchObject({ status: "stopped", stopReason: "no_credits" });
    expect(body.batch?.counts.skipped).toBe(2);
    expect(
      body.batch?.items.filter((item) => item.outcome === "skipped").map((item) => item.reason),
    ).toEqual(["no_credits", "no_credits"]);
    expect(body.batch?.items.find((item) => item.companyId === first.companyId)).toMatchObject({
      outcome: "failed",
      reason: "no_credits",
    });
    expect((await eventsOf(s.workspaceId, "research.batch_finished"))[0]?.payload).toMatchObject({
      outcome: "stopped",
      reason: "no_credits",
      started: RESEARCH_BATCH_CONCURRENCY,
      skipped: 2,
    });
    // The runs still going end without starting more.
    await finish(s.workspaceId, second, { status: "stopped", reason: "no_credits" });
    expect(startsIn(s.workspaceId)).toHaveLength(RESEARCH_BATCH_CONCURRENCY);
  });

  it("CR-121 AC-F012-2 an archived workspace is refused, and a running batch stops", async () => {
    const s = await setUp(RESEARCH_BATCH_CONCURRENCY + 1);
    await send("POST", s.path, s.as, {});
    await s.archive();
    await deliver(s.workspaceId, "research.batch_requested");
    expect(startsIn(s.workspaceId)).toHaveLength(0);
    const [batch] = await db().forWorkspace(s.workspaceId).select(researchBatches);
    expect(batch).toMatchObject({ status: "stopped", stopReason: "workspace_archived" });
    const refused = await send("POST", s.path, s.as, {});
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "research.workspace_inactive" } });
  });

  it("CR-121 a company whose run started meanwhile, or that joined the do-not-contact list, is skipped when its turn comes", async () => {
    const s = await setUp(2);
    await send("POST", s.path, s.as, {});
    const [newest, older] = s.ids.toSorted().reverse();
    if (newest === undefined || older === undefined) throw new Error("no companies");
    await doNotContact(s.workspaceId, older);
    const other = await personaOf(s.as);
    await send("POST", `/v1/personas/${other.id}/calibration`, s.as);
    await deliver(s.workspaceId, "research.batch_requested");
    const body = await read(s.path, s.as);
    expect(
      Object.fromEntries((body.batch?.items ?? []).map((item) => [item.companyId, item.reason])),
    ).toEqual({ [newest]: "running", [older]: "do_not_contact" });
    expect(body.batch?.status).toBe("finished");
  });

  it("CL-SEC-01 CR-121 reading needs resources.read; asking and stopping offers.update; a persona one may not see is not there", async () => {
    const s = await setUp(1);
    expect((await send("GET", s.path, { ...s.as, deny: "resources.read" })).status).toBe(403);
    const editing = { ...s.as, deny: "offers.update" as const };
    expect((await send("POST", s.path, editing, {})).status).toBe(403);
    expect((await send("POST", `${s.path}/stop`, editing)).status).toBe(403);
    const secret = await personaOf(s.as, {}, false);
    const other = member(s.workspaceId);
    expect((await send("GET", `/v1/personas/${secret.id}/research`, other)).status).toBe(404);
    expect((await send("POST", `/v1/personas/${secret.id}/research`, other, {})).status).toBe(404);
  });
});
