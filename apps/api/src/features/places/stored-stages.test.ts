// CR-230: the stored stages follow every row that decides a place. After each
// change, what is stored is what the places' own expressions say now.
import { newId, type Id } from "@ce/core/ids";
import { placeOf } from "@ce/core/places";
import {
  angleReviews,
  angles,
  campaigns,
  companies,
  companyPlace,
  contacts,
  dncDomains,
  enrolledPlace,
  enrolledStranger,
  enrollments,
  eq,
  fitScores,
  personPlace,
  placeMarks,
  researchBatches,
  researchBriefs,
  resultEnrollments,
  tasks,
  type ScopedQuery,
} from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  db,
  launchedCampaign,
  provisionedWorkspace,
  send,
  useRecordedWorkflows,
  useReview,
} from "../campaigns/fixtures/campaigns.ts";
import { enrollmentFacts } from "../results/enrollment-facts.ts";
import { freshPlaces, refreshStalePlaces } from "./refresh.ts";
import { createEventRuntime } from "../../events/runtime.ts";

useReview();
useRecordedWorkflows();

/** Every stored place beside the one worked out now. */
async function stored(workspaceId: Id<"ws">) {
  expect(await freshPlaces(db(), workspaceId)).toBe(true);
  const workspace = db().forWorkspace(workspaceId);
  expect(await workspace.select(placeMarks)).toEqual([]);
  const [people, firms, strangers, others] = await Promise.all([
    workspace.aggregate(
      contacts,
      { id: contacts.id, kept: contacts.stage, now: personPlace() },
      { groupBy: [contacts.id] },
    ),
    workspace.aggregate(
      companies,
      { id: companies.id, kept: companies.stage, now: companyPlace() },
      { groupBy: [companies.id] },
    ),
    workspace.aggregate(
      enrollments,
      { id: enrollments.id, kept: enrollments.stage, now: enrolledPlace() },
      { where: enrolledStranger(), groupBy: [enrollments.id] },
    ),
    workspace.select(enrollments),
  ]);
  const alone = new Set(strangers.map(({ id }) => id));
  return {
    rows: [...people, ...firms, ...strangers],
    // Someone in the list of people is never counted by their enrolment too.
    twice: others.filter(({ id, stage }) => stage !== null && !alone.has(id)),
  };
}

async function expectTrue(workspaceId: Id<"ws">, after: string): Promise<string[]> {
  const { rows, twice } = await stored(workspaceId);
  expect(
    rows.filter(({ kept, now }) => kept !== placeOf(now).stage),
    after,
  ).toEqual([]);
  expect(twice, after).toEqual([]);
  return rows.map(({ id, now }) => `${id} ${now}`).sort();
}

describe("stored stages (CR-230)", () => {
  it("CR-230 follow every kind of row that decides a place, also when it goes", async () => {
    const { as, workspaceId, companyId, contactId, runId } = await launchedCampaign();
    const workspace = db().forWorkspace(workspaceId);
    const seen: string[][] = [await expectTrue(workspaceId, "launched")];
    const step = async (after: string, ...queries: ScopedQuery<unknown>[]) => {
      for (const query of queries) await query;
      const places = await expectTrue(workspaceId, after);
      // Each step is one that moves somebody, so a missing trigger cannot hide.
      expect(places, after).not.toEqual(seen.at(-1));
      seen.push(places);
    };
    const [angle] = await workspace.select(angles);
    await step("angle flagged", workspace.update(angles, { status: "flagged" }));
    await step("angle deleted", workspace.delete(angles));
    if (angle === undefined) throw new Error("no angle");
    await step("angle written", workspace.insert(angles, { ...angle, status: "ready" }));
    const approved = await send("POST", `/v1/review/${contactId}/approve`, as, { runId });
    expect(approved.status).toBe(200);
    await step("approved");
    await step("campaign paused", workspace.update(campaigns, { status: "paused" }));
    await step("campaign active", workspace.update(campaigns, { status: "active" }));
    await step("first email", workspace.update(enrollments, { stepsSent: 1 }));
    await step(
      "enrolment paused",
      workspace.update(enrollments, { status: "paused", pauseReason: "reply" }),
    );
    await step(
      "completed",
      workspace.update(enrollments, { status: "completed", pauseReason: null }),
    );
    const [enrolment] = await workspace.select(enrollments);
    if (enrolment === undefined) throw new Error("no enrolment");
    const facts = await enrollmentFacts(workspace, enrolment.id);
    for (const query of facts?.queries ?? []) await query;
    await step("answered", workspace.update(resultEnrollments, { replied: true }));
    await step("unsubscribed", workspace.update(resultEnrollments, { unsubscribed: true }));
    await step("results gone", workspace.delete(resultEnrollments));

    const [person] = await workspace.select(contacts, { where: eq(contacts.id, contactId) });
    if (person === undefined) throw new Error("no person");
    await step("person deleted: enrolled by address alone", workspace.delete(contacts));
    await step("person added again", workspace.insert(contacts, person));
    await step(
      "enrolment of another address",
      workspace.update(enrollments, { address: "other@elsewhere.example", contactId: null }),
    );
    await step("enrolment gone", workspace.delete(enrollments));
    await step("rejected", workspace.update(angleReviews, { decision: "rejected" }));
    await step("review gone", workspace.delete(angleReviews), workspace.delete(angles));

    const domain = { domain: "example", source: "manual" as const, addedBy: "t" };
    await step("domain listed", workspace.insert(dncDomains, domain));
    await step("domain off the list", workspace.delete(dncDomains));
    await step("person closed", workspace.update(contacts, { status: "closed" }));
    await step("person open", workspace.update(contacts, { status: "new" }));
    const mine = eq(companies.id, companyId);
    await step("company archived", workspace.update(companies, { archivedAt: 1 }, mine));
    await step("company restored", workspace.update(companies, { archivedAt: null }, mine));

    await step(
      "not a fit",
      workspace.delete(tasks),
      workspace.update(fitScores, { status: "rejected", rule: "size" }),
    );
    await step("no fit", workspace.delete(fitScores));
    await step("research failed", workspace.update(researchBriefs, { status: "failed" }));
    await step("research gone", workspace.delete(researchBriefs));
    const queued = { companyId, state: "queued" as const, runId: null, reason: null };
    await step(
      "queued for research",
      workspace.insert(researchBatches, {
        id: newId("evt"),
        personaId: angle.personaId,
        personaVersion: 1,
        correlationId: newId("cor"),
        status: "running",
        stopReason: null,
        items: [queued],
        revision: 1,
        requestedBy: "t",
        finishedAt: null,
      }),
    );
    await step(
      "research started",
      workspace.update(researchBatches, { items: [{ ...queued, state: "started" }] }),
    );
  });

  it("CR-230 the job works out what no read has, a part at a time and per workspace", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const other = await provisionedWorkspace();
    for (let at = 0; at < 3; at += 1) await companyIn(workspaceId);
    await companyIn(other.workspaceId);
    const workspace = db().forWorkspace(workspaceId);
    expect(await workspace.select(placeMarks)).toHaveLength(3);
    expect(await db().refreshPlaces(workspaceId, { marks: 1, parts: 2 })).toBe(false);
    expect(await workspace.select(placeMarks)).toHaveLength(1);
    expect(await db().forWorkspace(other.workspaceId).select(placeMarks)).toHaveLength(1);
    expect(await refreshStalePlaces(createEventRuntime(env))).toBe(2);
    expect(await db().staleWorkspaces(10)).toEqual([]);
    const rows = await workspace.select(companies);
    expect(rows.map(({ stage }) => stage)).toEqual(["not_started", "not_started", "not_started"]);
  });
});
