// CR-177: someone a sequence is emailing is left alone. Calibration does not
// research their company again, Review does not offer them for an email a
// later run wrote, and approving that email anyway is refused with its own
// code instead of answering the running enrolment as if it had worked. Once
// a person stops the enrolment, they may be reviewed and approved again.
import { newId, type Id } from "@ce/core/ids";
import { angleReviews, angles, enrollments, eq, fitScores, researchBriefs } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  db,
  eventsOf,
  mailboxFor,
  researchStarts,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

/** A contact enrolled from their first run's email, whose company was then researched again. */
async function emailedThenResearched() {
  const setUp = await waitingAngle();
  const target = {
    sequenceId: await sequenceFor(setUp.as),
    mailboxId: await mailboxFor(setUp.as),
  };
  const approve = (runId: string, slots?: Record<string, string>) =>
    send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, { runId, ...target, slots });
  const first = await approve(setUp.runId);
  expect(first.status).toBe(200);
  const later = newId("cor");
  const data = db();
  const workspace = data.forWorkspace(setUp.workspaceId);
  const [written] = await workspace.select(angles, { where: eq(angles.runId, setUp.runId) });
  if (written === undefined) throw new Error("no angle");
  await data.batch([
    workspace.update(researchBriefs, { runId: later }, eq(researchBriefs.runId, setUp.runId)),
    workspace.update(fitScores, { runId: later }, eq(fitScores.runId, setUp.runId)),
    workspace.insert(angles, {
      ...written,
      runId: later,
      slots: { ...written.slots, opener: "Northwind just opened a second studio in Leeds." },
    }),
  ]);
  const queued = async () => {
    const answer = await send("GET", "/v1/review", setUp.as);
    return (await answer.json<{ items: { contactId: string; runId: string }[] }>()).items;
  };
  const stop = async () => {
    const [live] = await db().forWorkspace(setUp.workspaceId).select(enrollments);
    const stopped = await send("POST", `/v1/enrollments/${live?.id ?? ""}/stop`, setUp.as);
    expect(stopped.status).toBe(200);
  };
  return { ...setUp, later, approve, queued, stop };
}

const reviewsOf = async (workspaceId: Id<"ws">) =>
  await db().forWorkspace(workspaceId).select(angleReviews);

describe("someone a sequence is emailing", () => {
  it("CR-177 is not offered in Review for a later run's email until their enrolment is stopped", async () => {
    const s = await emailedThenResearched();
    expect(await s.queued()).toEqual([]);
    await s.stop();
    expect(await s.queued()).toEqual([
      expect.objectContaining({ contactId: s.contactId, runId: s.later }),
    ]);
  });

  it("CR-177 approving a later run's email is refused as review.already_emailing and records nothing", async () => {
    const s = await emailedThenResearched();
    const refused = await s.approve(s.later);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "review.already_emailing" } });
    expect((await reviewsOf(s.workspaceId)).map((review) => review.runId)).toEqual([s.runId]);
    expect(await eventsOf(s.workspaceId, "angle.approved")).toHaveLength(1);
  });

  it("CR-177 CR-123 approving again after the decision was lost answers the running enrolment; other texts are refused", async () => {
    const s = await emailedThenResearched();
    // The enrolment stands without its decision, as one made before CR-123 FLOW-9 could.
    const data = db();
    const workspace = data.forWorkspace(s.workspaceId);
    await data.batch([workspace.delete(angleReviews, eq(angleReviews.runId, s.runId))]);
    expect((await s.approve(s.later)).status).toBe(409);
    expect(await reviewsOf(s.workspaceId)).toEqual([]);
    await data.batch([
      workspace.update(fitScores, { runId: s.runId }, eq(fitScores.companyId, s.companyId)),
    ]);
    const again = await s.approve(s.runId);
    expect(again.status).toBe(200);
    const [live] = await workspace.select(enrollments);
    expect((await reviewsOf(s.workspaceId)).map((review) => review.enrollmentId)).toEqual([
      live?.id,
    ]);
  });
});

describe("calibration", () => {
  it("CR-177 leaves out companies a sequence is emailing, even when the sample is smaller", async () => {
    const s = await emailedThenResearched();
    const fresh = await companyIn(s.workspaceId);
    const started = await send("POST", `/v1/personas/${s.persona.id}/calibration`, s.as);
    expect(started.status).toBe(201);
    const runs = () => researchStarts.filter((run) => run.workspaceId === s.workspaceId);
    expect(runs().map((run) => run.companyId)).toEqual([fresh]);
  });

  it("CR-177 answers calibration.no_companies when every company is being emailed, and takes them back once stopped", async () => {
    const s = await emailedThenResearched();
    const path = `/v1/personas/${s.persona.id}/calibration`;
    const refused = await send("POST", path, s.as);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ error: { code: "calibration.no_companies" } });
    await s.stop();
    expect((await send("POST", path, s.as)).status).toBe(201);
  });
});
