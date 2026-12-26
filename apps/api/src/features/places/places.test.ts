// CR-204: everyone has exactly one place, with the reason, and the counts
// are everybody: from an import to the last email, and every way out of it.
import { newId, type Id } from "@ce/core/ids";
import { COMPANY_STAGES, PERSON_STAGES } from "@ce/core/places";
import { MS_PER_DAY } from "@ce/core/time";
import {
  campaigns,
  companies,
  contacts,
  dncDomains,
  enrollments,
  eq,
  fitScores,
  researchBatches,
  researchBriefs,
  resultEnrollments,
  type NewRow,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  companyIn,
  contactWithAngle,
  db,
  launchedCampaign,
  member,
  personaOf,
  provisionedWorkspace,
  researchedIn,
  send,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
  type As,
} from "../campaigns/fixtures/campaigns.ts";
import { enrollmentFacts } from "../results/enrollment-facts.ts";
import type { PlaceCounts } from "./counts.ts";
import type { PersonPlace } from "./people.ts";

useReview();
useRecordedWorkflows();

type Page = { items: PersonPlace[]; next: string | null };

async function read<T>(as: As, path: string): Promise<T> {
  const response = await send("GET", path, as);
  expect(response.status, path).toBe(200);
  return await response.json<T>();
}
const people = async (as: As, query = "") => await read<Page>(as, `/v1/places${query}`);
const counts = async (as: As) => await read<PlaceCounts>(as, "/v1/places/counts");
const total = (each: Record<string, number>) => Object.values(each).reduce((sum, n) => sum + n, 0);

async function personAt(workspaceId: Id<"ws">, companyId: string, over = {}): Promise<Id<"ct">> {
  const id = newId("ct");
  await db()
    .forWorkspace(workspaceId)
    .insert(contacts, {
      id,
      companyId,
      email: `${id.toLowerCase()}@northwind.example`,
      name: "Ana Reyes",
      firstName: "Ana",
      title: null,
      timeZone: null,
      status: "new",
      importId: null,
      addedBy: "test",
      ...over,
    });
  return id;
}

async function placeOf(as: As, id: string): Promise<PersonPlace> {
  const found = (await people(as)).items.find((each) => each.id === id);
  if (found === undefined) throw new Error(`${id} is hidden`);
  // CR-230: the stored stage, which the filter and the counts read, says the same.
  const alike = (await people(as, `?stage=${found.stage}`)).items.map((each) => each.id);
  expect(alike, found.stage).toContain(id);
  expect((await counts(as)).people[found.stage]).toBe(alike.length);
  return found;
}

describe("where everyone stands (CR-204)", () => {
  it("CR-204 follows a person from Review to the queue, the sequence and every way it ends", async () => {
    const { as, workspaceId, contactId, runId, campaign } = await launchedCampaign();
    expect(await placeOf(as, contactId)).toMatchObject({ stage: "in_review", reason: "ready" });
    const queue = await read<{ items: { contactId: string }[] }>(as, "/v1/review");
    expect(queue.items.map((each) => each.contactId)).toEqual([contactId]);

    const approved = await send("POST", `/v1/review/${contactId}/approve`, as, { runId });
    expect(approved.status).toBe(200);
    const queued = await placeOf(as, contactId);
    expect(queued).toMatchObject({ stage: "queued", reason: null, campaignId: campaign.id });
    expect(queued.nextAt).not.toBeNull();
    // CR-238: the zone their emails go out in.
    expect(queued.timeZone).toEqual(expect.any(String));

    const workspace = db().forWorkspace(workspaceId);
    const change = async (changes: Partial<NewRow<typeof enrollments>>) => {
      await workspace.update(enrollments, changes);
      const { stage, reason, nextAt } = await placeOf(as, contactId);
      return { stage, reason, nextAt };
    };
    const sentAt = clock.now();
    expect(await change({ stepsSent: 1, lastSentAt: sentAt })).toEqual({
      stage: "in_sequence",
      reason: null,
      nextAt: sentAt + 3 * MS_PER_DAY,
    });
    await workspace.update(campaigns, { status: "paused" });
    expect(await change({})).toMatchObject({ stage: "paused", reason: "campaign_paused" });
    await workspace.update(campaigns, { status: "active" });
    const resumeAt = sentAt + MS_PER_DAY;
    expect(await change({ status: "paused", pauseReason: "out_of_office", resumeAt })).toEqual({
      stage: "paused",
      reason: "out_of_office",
      nextAt: resumeAt,
    });
    const ended = { pauseReason: null, resumeAt: null, endedAt: sentAt };
    expect(await change({ ...ended, status: "completed" })).toEqual({
      stage: "finished",
      reason: null,
      nextAt: null,
    });
    // CR-220: they answered after the last email; the enrolment itself stays completed.
    const [enrolment] = await workspace.select(enrollments);
    const { facts, queries } = (await enrollmentFacts(workspace, enrolment?.id ?? "")) ?? {};
    if (facts === undefined || queries === undefined) throw new Error("no results to change");
    for (const query of queries) await query;
    await workspace.update(resultEnrollments, { replied: true });
    expect(await change({})).toMatchObject({ stage: "replied", reason: "replied" });
    await workspace.update(resultEnrollments, { unsubscribed: true });
    expect(await change({})).toMatchObject({ stage: "stopped", reason: "unsubscribed" });
    expect(await change({ status: "stopped", stopReason: "replied" })).toMatchObject({
      stage: "replied",
      reason: "replied",
    });
    expect(await change({ stopReason: "bounced" })).toMatchObject({
      stage: "stopped",
      reason: "bounced",
    });
  });

  it("CR-204 says why nobody writes to someone, and hides nobody", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const persona = await personaOf(as);
    const workspace = db().forWorkspace(workspaceId);
    const untouched = await companyIn(workspaceId);
    const rejected = await companyIn(workspaceId);
    await researchedIn(workspaceId, rejected, persona.id, { status: "rejected", rule: "size" });
    const failed = await companyIn(workspaceId);
    await researchedIn(workspaceId, failed, persona.id);
    await workspace.delete(fitScores, eq(fitScores.companyId, failed));
    await workspace.update(
      researchBriefs,
      { status: "failed", failureReason: "error" },
      eq(researchBriefs.companyId, failed),
    );
    const listed = await companyIn(workspaceId);
    await workspace.insert(dncDomains, {
      domain: "listed.example",
      source: "manual",
      addedBy: "t",
    });
    await workspace.update(companies, { domain: "eu.listed.example" }, eq(companies.id, listed));
    const fits = await companyIn(workspaceId);
    await researchedIn(workspaceId, fits, persona.id);
    const queued = await companyIn(workspaceId);
    await workspace.insert(researchBatches, {
      id: newId("evt"),
      personaId: persona.id,
      personaVersion: 1,
      correlationId: newId("cor"),
      status: "running",
      stopReason: null,
      items: [{ companyId: queued, state: "queued", runId: null, reason: null }],
      revision: 1,
      requestedBy: "t",
      finishedAt: null,
    });
    const places: [string, string, string | null][] = [
      [await personAt(workspaceId, untouched), "not_started", "not_researched"],
      [await personAt(workspaceId, rejected), "left_out", "not_a_fit"],
      [await personAt(workspaceId, failed), "left_out", "research_failed"],
      [await personAt(workspaceId, listed), "left_out", "do_not_contact"],
      [await personAt(workspaceId, fits), "not_started", "not_asked"],
      [
        await personAt(workspaceId, fits, { email: "sam@listed.example" }),
        "left_out",
        "do_not_contact",
      ],
      [await personAt(workspaceId, fits, { status: "closed" }), "left_out", "closed"],
      [await personAt(workspaceId, queued), "researching", "queued"],
    ];
    const page = await people(as);
    expect(page.items.map(({ id, stage, reason }) => [id, stage, reason]).sort()).toEqual(
      [...places].sort(),
    );
    expect(page.items.find(({ reason }) => reason === "not_a_fit")?.detail).toContain("Agency");

    const all = await counts(as);
    expect(Object.keys(all.people)).toEqual([...PERSON_STAGES]);
    expect(Object.keys(all.companies)).toEqual([...COMPANY_STAGES]);
    expect(total(all.people)).toBe(places.length);
    expect(all.companies).toEqual({
      not_started: 1,
      researching: 1,
      needs_look: 0,
      fits: 1,
      not_a_fit: 1,
      failed: 1,
      do_not_contact: 1,
    });
    const only = await people(as, "?stage=left_out");
    expect(only.items).toHaveLength(all.people.left_out);
    expect((await people(as, `?companyId=${fits}`)).items).toHaveLength(3);
    expect((await people(as, "?q=ana%20rey")).items).toHaveLength(places.length);
    const companiesAt = await read<{ items: { id: string; place: unknown }[] }>(
      as,
      "/v1/companies?stage=not_a_fit",
    );
    expect(companiesAt.items).toMatchObject([
      { id: rejected, place: { stage: "not_a_fit", reason: "size" } },
    ]);
  });

  it("CR-204 lists someone enrolled by address alone, and pages through everybody once", async () => {
    const { as, workspaceId, companyId, contactId, runId } = await launchedCampaign();
    const workspace = db().forWorkspace(workspaceId);
    await send("POST", `/v1/review/${contactId}/approve`, as, { runId });
    const [row] = await workspace.select(enrollments);
    if (row === undefined) throw new Error("not enrolled");
    const stranger = newId("enr");
    await workspace.insert(enrollments, {
      ...row,
      id: stranger,
      address: "someone@elsewhere.example",
      contactId: null,
      companyId: null,
    });
    for (let index = 0; index < 50; index += 1) await personAt(workspaceId, companyId);
    const first = await people(as);
    expect(first.items).toHaveLength(50);
    const second = await people(as, `?before=${first.next ?? ""}`);
    expect(second.next).toBeNull();
    const ids = [...first.items, ...second.items].map((each) => each.id);
    expect(new Set(ids).size).toBe(52);
    expect(ids.at(-1)).toBe(stranger);
    expect(second.items.at(-1)).toMatchObject({
      contactId: null,
      email: "someone@elsewhere.example",
      stage: "queued",
    });
    expect(total((await counts(as)).people)).toBe(52);
  });

  it("CR-204 a flagged email and one without an address say so; a private persona is not named", async () => {
    const { as, workspaceId, companyId, runId, persona, contactId } = await waitingAngle({
      status: "flagged",
    });
    const noAddress = await contactWithAngle(workspaceId, companyId, runId, persona.id, {
      email: null,
    });
    expect((await placeOf(as, contactId)).reason).toBe("flagged");
    expect((await placeOf(as, noAddress)).reason).toBe("address_needed");
    const own = await personaOf(as, {}, false);
    const other = await companyIn(workspaceId);
    const run = await researchedIn(workspaceId, other, own.id);
    const theirs = await contactWithAngle(workspaceId, other, run, own.id);
    expect((await placeOf(as, theirs)).reason).toBe("ready");
    const colleague = member(workspaceId);
    expect((await placeOf(colleague, theirs)).reason).toBe("private_persona");
  });
});
