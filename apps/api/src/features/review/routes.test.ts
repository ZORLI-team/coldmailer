// T-052: the review queue API (F-041). Researched contacts wait best fit
// first; approving enrols the contact in the sequence picked through the
// sequence engine (AC-F041-1), recording whether the slot texts were edited
// per persona version and angle (AC-F041-3); rejecting records a reason from
// the fixed list. Reading needs resources.read, deciding drafts.approve.
import { newId } from "@ce/core/ids";
import { angleReviews, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  contactWithAngle,
  db,
  eventsOf,
  mailboxFor,
  member,
  personaOf,
  researchedIn,
  send,
  sequenceFor,
  sequenceRuns,
  SLOTS,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

interface Queue {
  items: { contactId: string; companyName: string; score: number | null; status: string }[];
  next: number | null;
}

describe("/v1/review", () => {
  it("AC-F041-1 lists waiting angles best fit first, and shows one with its numbered claims and sources", async () => {
    const setUp = await waitingAngle();
    const other = await companyIn(setUp.workspaceId, { name: "Blue Kettle Marketing" });
    const run = await researchedIn(setUp.workspaceId, other, setUp.persona.id, { score: 91 });
    const best = await contactWithAngle(setUp.workspaceId, other, run, setUp.persona.id);
    const rejected = await companyIn(setUp.workspaceId, { name: "Orbital PR" });
    const turnedAway = await researchedIn(setUp.workspaceId, rejected, setUp.persona.id, {
      status: "rejected",
      score: 30,
    });
    await contactWithAngle(setUp.workspaceId, rejected, turnedAway, setUp.persona.id);

    const listed = await send("GET", "/v1/review", setUp.as);
    expect(listed.status).toBe(200);
    const queue = await listed.json<Queue>();
    expect(queue.items.map((item) => [item.contactId, item.score])).toEqual([
      [best, 91],
      [setUp.contactId, 82],
    ]);
    expect(queue.next).toBeNull();

    const shown = await send("GET", `/v1/review/${setUp.contactId}`, setUp.as);
    expect(shown.status).toBe(200);
    expect(await shown.json()).toMatchObject({
      runId: setUp.runId,
      status: "ready",
      aiSlots: ["subject", "opener", "bridge", "ask"],
      email: { subject: SLOTS.subject },
      fit: { score: 82, threshold: 60 },
      contact: { name: "Daniel Okafor", email: { status: "valid", source: "page" } },
      claims: [
        {
          number: 1,
          about: "prospect",
          sources: [
            {
              quote: "monthly retainers for 120+ brands",
              kind: "evidence",
              pageTitle: "Services",
              url: "https://northwind.example/services",
            },
          ],
        },
      ],
      review: null,
    });
  });

  it("AC-F041-1 AC-F041-3 approve enrols the contact with the angle's slots and records an unedited approval", async () => {
    const setUp = await waitingAngle();
    const mailboxId = await mailboxFor(setUp.as);
    const sequenceId = await sequenceFor(setUp.as);
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
      sequenceId,
      mailboxId,
    });
    expect(approved.status).toBe(200);
    const decision = await approved.json<{ enrollmentId: string; edited: boolean }>();
    expect(decision).toMatchObject({ decision: "approved", edited: false, sequenceId });

    const [enrolled] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(enrollments, { where: eq(enrollments.id, decision.enrollmentId) });
    expect(enrolled).toMatchObject({
      sequenceId,
      mailboxId,
      contactId: setUp.contactId,
      companyId: setUp.companyId,
      timeZone: "America/New_York",
      values: { ai: SLOTS, data: { first_name: "Daniel", company: "Northwind Studio" } },
    });
    expect(sequenceRuns.started.map((each) => each.enrollmentId)).toContain(decision.enrollmentId);
    expect(await eventsOf(setUp.workspaceId, "angle.approved")).toEqual([
      {
        subject: `contact:${setUp.contactId}`,
        actor: setUp.as.userId,
        payload: {
          contactId: setUp.contactId,
          companyId: setUp.companyId,
          personaId: setUp.persona.id,
          personaVersion: 1,
          runId: setUp.runId,
          edited: false,
          sequenceId,
          enrollmentId: decision.enrollmentId,
        },
      },
    ]);
    // It leaves the queue and shows its decision; a second decision is refused.
    const queue = await (await send("GET", "/v1/review", setUp.as)).json<Queue>();
    expect(queue.items).toEqual([]);
    const shown = await send("GET", `/v1/review/${setUp.contactId}`, setUp.as);
    expect(await shown.json()).toMatchObject({ review: { decision: "approved", edited: false } });
    const again = await send("POST", `/v1/review/${setUp.contactId}/reject`, setUp.as, {
      runId: setUp.runId,
      reason: "not_a_fit",
    });
    expect(again.status).toBe(409);
  });

  it("AC-F041-3 an approval with changed slot texts is recorded as edited and enrols the edited words", async () => {
    const setUp = await waitingAngle();
    const opener = "Northwind is hiring a billing coordinator for its 120+ retainer brands.";
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
      sequenceId: await sequenceFor(setUp.as),
      mailboxId: await mailboxFor(setUp.as),
      slots: { opener },
    });
    expect(approved.status).toBe(200);
    const decision = await approved.json<{ enrollmentId: string }>();
    const [row] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(angleReviews, { where: eq(angleReviews.contactId, setUp.contactId) });
    expect(row).toMatchObject({
      decision: "approved",
      edited: true,
      personaId: setUp.persona.id,
      personaVersion: 1,
      runId: setUp.runId,
      slots: { ...SLOTS, opener },
    });
    const [enrolled] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(enrollments, { where: eq(enrollments.id, decision.enrollmentId) });
    expect(enrolled?.values.ai).toEqual({ ...SLOTS, opener });
    const [event] = await eventsOf(setUp.workspaceId, "angle.approved");
    expect(event?.payload).toMatchObject({ edited: true });
  });

  it("AC-F041-1 reject records a reason from the fixed list and emits angle.rejected", async () => {
    const setUp = await waitingAngle();
    const odd = await send("POST", `/v1/review/${setUp.contactId}/reject`, setUp.as, {
      runId: setUp.runId,
      reason: "too expensive",
    });
    expect(odd.status).toBe(400);
    const rejected = await send("POST", `/v1/review/${setUp.contactId}/reject`, setUp.as, {
      runId: setUp.runId,
      reason: "wrong_person",
    });
    expect(rejected.status).toBe(200);
    expect(await rejected.json()).toMatchObject({
      decision: "rejected",
      reason: "wrong_person",
      enrollmentId: null,
    });
    expect(await eventsOf(setUp.workspaceId, "angle.rejected")).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ reason: "wrong_person", runId: setUp.runId }) as unknown,
      }),
    ]);
    const queue = await (await send("GET", "/v1/review", setUp.as)).json<Queue>();
    expect(queue.items).toEqual([]);
  });

  it("AC-F041-1 approval is refused, and nothing enrolled, when the address may not be enrolled or the sequence needs other slots", async () => {
    const risky = await waitingAngle({ emailStatus: "risky" });
    const mailboxId = await mailboxFor(risky.as);
    const sequenceId = await sequenceFor(risky.as);
    const body = { runId: risky.runId, sequenceId, mailboxId };
    const refused = await send("POST", `/v1/review/${risky.contactId}/approve`, risky.as, body);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "review.not_enrollable", details: { reason: "risky" } },
    });

    const other = await waitingAngle();
    const needsMore = await sequenceFor(other.as, "Hi {{first_name}}, {{ai:proof_point}}");
    const missing = await send("POST", `/v1/review/${other.contactId}/approve`, other.as, {
      runId: other.runId,
      sequenceId: needsMore,
      mailboxId: await mailboxFor(other.as),
    });
    expect(missing.status).toBe(422);
    expect(await missing.json()).toMatchObject({
      error: { code: "review.sequence_slots_missing", details: { missing: ["ai:proof_point"] } },
    });

    const noZone = await waitingAngle({ timeZone: null });
    const zone = await send("POST", `/v1/review/${noZone.contactId}/approve`, noZone.as, {
      runId: noZone.runId,
      sequenceId: await sequenceFor(noZone.as),
      mailboxId: await mailboxFor(noZone.as),
    });
    expect(zone.status).toBe(422);
    expect(await zone.json()).toMatchObject({ error: { code: "review.time_zone_needed" } });
    for (const setUp of [risky, other, noZone]) {
      const rows = await db().forWorkspace(setUp.workspaceId).select(enrollments);
      expect(rows).toEqual([]);
      expect(await eventsOf(setUp.workspaceId, "angle.approved")).toEqual([]);
    }
  });

  it("AC-F041-1 a flagged angle is approved only once a person edited it", async () => {
    const setUp = await waitingAngle({ status: "flagged" });
    const body = {
      runId: setUp.runId,
      sequenceId: await sequenceFor(setUp.as),
      mailboxId: await mailboxFor(setUp.as),
    };
    const asIs = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, body);
    expect(asIs.status).toBe(422);
    expect(await asIs.json()).toMatchObject({ error: { code: "review.angle_flagged" } });
    const unknown = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      ...body,
      slots: { closing: "Thanks" },
    });
    expect(unknown.status).toBe(422);
    const edited = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      ...body,
      slots: { opener: "Northwind runs monthly retainers for 120+ brands." },
    });
    expect(edited.status).toBe(200);
    expect(await edited.json()).toMatchObject({ edited: true });
  });

  it("AC-F034-4 angles for a persona the member may not see stay out of their queue", async () => {
    const setUp = await waitingAngle();
    const secret = await personaOf(setUp.as, {}, false);
    const company = await companyIn(setUp.workspaceId);
    const run = await researchedIn(setUp.workspaceId, company, secret.id);
    const hidden = await contactWithAngle(setUp.workspaceId, company, run, secret.id);
    const colleague = member(setUp.workspaceId);
    const queue = await (await send("GET", "/v1/review", colleague)).json<Queue>();
    expect(queue.items.map((item) => item.contactId)).toEqual([setUp.contactId]);
    expect((await send("GET", `/v1/review/${hidden}`, colleague)).status).toBe(404);
    const owner = await (await send("GET", "/v1/review", setUp.as)).json<Queue>();
    expect(owner.items.map((item) => item.contactId).sort()).toEqual(
      [setUp.contactId, hidden].sort(),
    );
  });

  it("CL-SEC-01 reading needs resources.read and deciding drafts.approve", async () => {
    const setUp = await waitingAngle();
    const reading = { ...setUp.as, deny: "resources.read" as const };
    expect((await send("GET", "/v1/review", reading)).status).toBe(403);
    expect((await send("GET", `/v1/review/${setUp.contactId}`, reading)).status).toBe(403);
    const deciding = { ...setUp.as, deny: "drafts.approve" as const };
    const reject = await send("POST", `/v1/review/${setUp.contactId}/reject`, deciding, {
      runId: setUp.runId,
      reason: "not_a_fit",
    });
    expect(reject.status).toBe(403);
    const approve = await send("POST", `/v1/review/${setUp.contactId}/approve`, deciding, {
      runId: setUp.runId,
      sequenceId: newId("seq"),
      mailboxId: newId("mbx"),
    });
    expect(approve.status).toBe(403);
    expect((await send("GET", `/v1/review/${newId("ct")}`, setUp.as)).status).toBe(404);
  });
});
