// T-052: calibration (AC-F041-2). Starting one researches
// CALIBRATION_SAMPLE_SIZE of the workspace's companies for the persona's
// current version; a person marks each a fit or not; the marks (and review
// rejections) become proposed persona changes through the proposals
// handler, which a person applies as the next version or dismisses.
// Reading needs resources.read; the rest offers.update.
import { CALIBRATION_SAMPLE_SIZE } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { companies, dncDomains, eq, personaProposals, processedEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { runHandler } from "../../events/run-handler.ts";
import { queues } from "../mailboxes/fixtures/mailboxes-api.ts";
import { proposalsFromMarks, proposalsFromRejections } from "./index.ts";
import {
  clock,
  companyIn,
  contactWithAngle,
  db,
  eventsOf,
  member,
  personaOf,
  provisionedWorkspace,
  researchedIn,
  researchStarts,
  send,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

interface Calibration {
  personaVersion: number;
  calibration: {
    personaVersion: number;
    rated: number;
    sample: { companyId: string; research: string | null; mark: string | null }[];
  } | null;
  proposals: { key: string; kind: string; value: string | number; signals: number }[];
}

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });

/** Runs the proposals handler for each event of `type` the workspace committed, as the queue would. */
async function deliver(workspaceId: Id<"ws">, type: "calibration.marked" | "angle.rejected") {
  const handler = type === "calibration.marked" ? proposalsFromMarks() : proposalsFromRejections();
  const runtime = createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
  const events = queues
    .all()
    .filter((event) => event.workspaceId === workspaceId && event.type === type);
  for (const event of events) await runHandler(runtime, event, handler, 1, logger);
  return events;
}

async function calibrated(companies: number) {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const persona = await personaOf(as);
  const ids: Id<"co">[] = [];
  for (let at = 0; at < companies; at += 1)
    ids.push(await companyIn(workspaceId, { employees: 5000 }));
  return { workspaceId, as, persona, ids };
}

describe("calibration", () => {
  it("CR-222 leaves out archived and do-not-contact companies", async () => {
    const setUp = await calibrated(3);
    const [gone, blocked, left] = setUp.ids;
    const workspace = db().forWorkspace(setUp.workspaceId);
    const [row] = await workspace.select(companies, { where: eq(companies.id, blocked ?? "") });
    await workspace.update(companies, { archivedAt: 1 }, eq(companies.id, gone ?? ""));
    // The list holds the domain above the company's own, which covers it too (CR-225).
    const own = `mail.eu.uk.${row?.domain ?? ""}`;
    await workspace.update(companies, { domain: own }, eq(companies.id, blocked ?? ""));
    await workspace.insert(dncDomains, {
      ...{ domain: row?.domain ?? "", source: "manual", addedBy: "test" },
    });
    const path = `/v1/personas/${setUp.persona.id}`;
    const started = await (await send("POST", `${path}/calibration`, setUp.as)).json<Calibration>();
    expect(started.calibration?.sample.map(({ companyId }) => companyId)).toEqual([left]);
    const research = await send("GET", `${path}/research`, setUp.as);
    expect(await research.json()).toMatchObject({ waiting: 0 });
  });

  it("AC-F041-2 researches CALIBRATION_SAMPLE_SIZE companies for the persona's current version", async () => {
    const setUp = await calibrated(CALIBRATION_SAMPLE_SIZE + 2);
    const before = await send("GET", `/v1/personas/${setUp.persona.id}/calibration`, setUp.as);
    expect(await before.json()).toMatchObject({ calibration: null, proposals: [] });
    const started = await send("POST", `/v1/personas/${setUp.persona.id}/calibration`, setUp.as);
    expect(started.status).toBe(201);
    const body = await started.json<Calibration>();
    expect(body.calibration?.sample).toHaveLength(CALIBRATION_SAMPLE_SIZE);
    expect(body.calibration).toMatchObject({ personaVersion: 1, rated: 0 });
    expect(body.calibration?.sample.every((each) => each.research === "running")).toBe(true);
    const runs = researchStarts.filter((run) => run.workspaceId === setUp.workspaceId);
    expect(runs).toHaveLength(CALIBRATION_SAMPLE_SIZE);
    expect(
      runs.every((run) => run.personaId === setUp.persona.id && run.personaVersion === 1),
    ).toBe(true);
    expect(runs.map((run) => run.actor)).toContain(setUp.as.userId);
    // Newest companies first; no company is researched twice.
    expect(new Set(runs.map((run) => run.companyId)).size).toBe(CALIBRATION_SAMPLE_SIZE);
    expect(body.calibration?.sample.map((each) => each.companyId)).toEqual(
      [...setUp.ids].sort().reverse().slice(0, CALIBRATION_SAMPLE_SIZE),
    );
  });

  it("AC-F041-2 answers 422 when the workspace has no company to research", async () => {
    const setUp = await calibrated(0);
    const started = await send("POST", `/v1/personas/${setUp.persona.id}/calibration`, setUp.as);
    expect(started.status).toBe(422);
    expect(await started.json()).toMatchObject({ error: { code: "calibration.no_companies" } });
  });

  it("AC-F041-2 fit and not-fit marks become a proposed change, applied as the persona's next version", async () => {
    const setUp = await calibrated(3);
    await send("POST", `/v1/personas/${setUp.persona.id}/calibration`, setUp.as);
    const [high, middle, low] = setUp.ids.toSorted().reverse();
    if (high === undefined || middle === undefined || low === undefined)
      throw new Error("no sample");
    // A rule turned one away for its size, and the person says it is a fit.
    await researchedIn(setUp.workspaceId, high, setUp.persona.id, { score: 88 });
    await researchedIn(setUp.workspaceId, middle, setUp.persona.id, { score: 75 });
    await researchedIn(setUp.workspaceId, low, setUp.persona.id, {
      ...{ status: "rejected", source: "rules", rule: "size", score: null },
    });
    const mark = (companyId: string, value: string) =>
      send("PUT", `/v1/personas/${setUp.persona.id}/calibration/marks/${companyId}`, setUp.as, {
        mark: value,
      });
    expect((await mark(high, "fit")).status).toBe(200);
    expect((await mark(middle, "not_fit")).status).toBe(200);
    const marked = await mark(low, "fit");
    expect((await marked.json<Calibration>()).calibration?.rated).toBe(3);
    expect((await mark(newId("co"), "fit")).status).toBe(404);
    expect(await eventsOf(setUp.workspaceId, "calibration.marked")).toHaveLength(3);
    expect((await eventsOf(setUp.workspaceId, "calibration.marked"))[2]?.payload).toEqual({
      companyId: low,
      personaId: setUp.persona.id,
      personaVersion: 1,
      mark: "fit",
    });

    await deliver(setUp.workspaceId, "calibration.marked");
    const read = await send("GET", `/v1/personas/${setUp.persona.id}/calibration`, setUp.as);
    const view = await read.json<Calibration>();
    expect(view.proposals).toEqual([
      { key: "widen_size_max:5000", kind: "widen_size_max", value: 5000, signals: 1 },
    ]);

    const applied = await send(
      "POST",
      `/v1/personas/${setUp.persona.id}/proposals/apply`,
      setUp.as,
      {
        key: "widen_size_max:5000",
      },
    );
    expect(applied.status).toBe(200);
    expect(await applied.json()).toEqual({ version: 2 });
    const persona = await send("GET", `/v1/personas/${setUp.persona.id}`, setUp.as);
    expect(await persona.json()).toMatchObject({ version: 2, companies: { employeesMax: 5000 } });
    const after = await (
      await send("GET", `/v1/personas/${setUp.persona.id}/calibration`, setUp.as)
    ).json<Calibration>();
    expect(after.proposals).toEqual([]);
    const again = await send("POST", `/v1/personas/${setUp.persona.id}/proposals/apply`, setUp.as, {
      key: "widen_size_max:5000",
    });
    expect(again.status).toBe(404);
  });

  it("AC-F041-2 wrong-person and not-a-fit rejections propose removing a title and a negative keyword; a dismissal sticks", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const persona = await personaOf(as);
    for (const industry of ["Debt collection", "Debt collection"]) {
      const company = await companyIn(workspaceId, { industry });
      const run = await researchedIn(workspaceId, company, persona.id);
      for (const title of ["Finance Manager"]) {
        const contact = await contactWithAngle(workspaceId, company, run, persona.id, { title });
        const second = await contactWithAngle(workspaceId, company, run, persona.id, { title });
        for (const [id, reason] of [
          [contact, "wrong_person"],
          [second, "not_a_fit"],
        ] as const)
          expect(
            (await send("POST", `/v1/review/${id}/reject`, as, { runId: run, reason })).status,
          ).toBe(200);
      }
    }
    const delivered = await deliver(workspaceId, "angle.rejected");
    expect(delivered).toHaveLength(4);
    const view = await (
      await send("GET", `/v1/personas/${persona.id}/calibration`, as)
    ).json<Calibration>();
    expect(view.proposals.map((each) => each.key).sort()).toEqual([
      "add_negative:debt collection",
      "remove_title:finance manager",
    ]);
    const dismissed = await send("POST", `/v1/personas/${persona.id}/proposals/dismiss`, as, {
      key: "remove_title:finance manager",
    });
    expect(dismissed.status).toBe(200);
    expect((await dismissed.json<Calibration>()).proposals.map((each) => each.key)).toEqual([
      "add_negative:debt collection",
    ]);
    // Delivered again (a redelivery is skipped; a new rejection works it out again), it stays dismissed.
    await deliver(workspaceId, "angle.rejected");
    const rows = await db().forWorkspace(workspaceId).select(personaProposals);
    expect(rows.find((row) => row.key === "remove_title:finance manager")?.status).toBe(
      "dismissed",
    );
  });

  it("CL-EVENT-03 a marked event delivered twice is handled once", async () => {
    const setUp = await calibrated(1);
    await send("POST", `/v1/personas/${setUp.persona.id}/calibration`, setUp.as);
    const [company] = setUp.ids;
    if (company === undefined) throw new Error("no company");
    await send("PUT", `/v1/personas/${setUp.persona.id}/calibration/marks/${company}`, setUp.as, {
      mark: "fit",
    });
    const [event] = await deliver(setUp.workspaceId, "calibration.marked");
    await deliver(setUp.workspaceId, "calibration.marked");
    const marks = await db().forWorkspace(setUp.workspaceId).select(processedEvents);
    expect(marks.filter((row) => row.eventId === event?.id)).toHaveLength(1);
  });

  it("CL-SEC-01 reading needs resources.read; starting, marking and deciding proposals offers.update", async () => {
    const setUp = await calibrated(1);
    const path = `/v1/personas/${setUp.persona.id}`;
    const reading = { ...setUp.as, deny: "resources.read" as const };
    expect((await send("GET", `${path}/calibration`, reading)).status).toBe(403);
    const editing = { ...setUp.as, deny: "offers.update" as const };
    expect((await send("POST", `${path}/calibration`, editing)).status).toBe(403);
    const [company] = setUp.ids;
    expect(
      (await send("PUT", `${path}/calibration/marks/${String(company)}`, editing, { mark: "fit" }))
        .status,
    ).toBe(403);
    expect((await send("POST", `${path}/proposals/apply`, editing, { key: "x" })).status).toBe(403);
    expect((await send("POST", `${path}/proposals/dismiss`, editing, { key: "x" })).status).toBe(
      403,
    );
    // A persona someone else keeps personal is not there for them.
    const secret = await personaOf(setUp.as, {}, false);
    const other = member(setUp.workspaceId);
    expect((await send("GET", `/v1/personas/${secret.id}/calibration`, other)).status).toBe(404);
  });
});
