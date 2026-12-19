// T-053: what campaigns add to other features through their registries:
// reply drafts in a campaign's thread read the offer it sells (CR-067), mail
// from a claimed company is known to the outreach filter (CR-050), and an
// enrolment names the contact's stored time zone when none is given (CR-071).
import { and, angles, contacts, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { outreachDirectory } from "../inbound/directory.ts";
import { campaignOfferSource } from "./offer-source.ts";
import {
  campaignOf,
  db,
  domainIn,
  FOOTER,
  launchedCampaign,
  mailboxFor,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

const OFFER = {
  name: "InvoiceBot for agencies",
  oneLiner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
  productUrl: "https://invoicebot.example/",
  valueProps: ["Stops reminders the moment a client pays"],
  proofPoints: [],
  pricing: { text: "Pricing is shared on a call.", published: false },
};

describe("campaigns in other features", () => {
  it("CR-067 a reply in a campaign's thread is drafted from the offer the campaign sells", async () => {
    const setUp = await waitingAngle();
    const created = await send("POST", "/v1/offers", setUp.as, OFFER);
    const offer = await created.json<{ id: string }>();
    const mailboxId = await mailboxFor(setUp.as);
    await domainIn(setUp.workspaceId);
    const campaign = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: await sequenceFor(setUp.as),
      mailboxIds: [mailboxId],
      footer: FOOTER,
      offerId: offer.id,
    });
    await send("POST", `/v1/campaigns/${campaign.id}/launch`, setUp.as);
    // CR-139: an angle written for another offer would pitch one thing and reply with another.
    const mismatched = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(mismatched.status).toBe(409);
    expect(await mismatched.json()).toMatchObject({
      error: { code: "review.angle_offer_differs" },
    });
    const database = db();
    await database.batch([
      database
        .forWorkspace(setUp.workspaceId)
        .update(
          angles,
          { offerId: offer.id, offerVersion: 1 },
          and(eq(angles.contactId, setUp.contactId), eq(angles.runId, setUp.runId)),
        ),
    ]);
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    const { enrollmentId } = await approved.json<{ enrollmentId: string }>();
    const [row] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(enrollments, { where: eq(enrollments.id, enrollmentId) });
    const layer = await campaignOfferSource({
      repository: db().forWorkspace(setUp.workspaceId),
      workspaceId: setUp.workspaceId,
      mailboxId,
      threadId: "thr_01JC0000000000000000000000",
      contactId: null,
      companyId: null,
      prospectAddress: row?.address ?? "",
      questions: [],
    });
    expect(layer).toMatchObject({
      name: "InvoiceBot for agencies",
      facts: expect.arrayContaining([
        expect.objectContaining({ kind: "one_liner", text: OFFER.oneLiner }),
      ]) as unknown,
    });
    const outside = await campaignOfferSource({
      repository: db().forWorkspace(setUp.workspaceId),
      workspaceId: setUp.workspaceId,
      mailboxId,
      threadId: "thr_01JC0000000000000000000000",
      contactId: null,
      companyId: null,
      prospectAddress: "someone@elsewhere.example",
      questions: [],
    });
    expect(outside).toBeNull();
  });

  it("CR-050 mail from anyone at a company a campaign holds is known to the outreach filter", async () => {
    const setUp = await launchedCampaign();
    const workspace = db().forWorkspace(setUp.workspaceId);
    expect(await outreachDirectory.find(workspace, "ana@northwind.example")).toBeNull();
    await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, { runId: setUp.runId });
    expect(await outreachDirectory.find(workspace, "ana@northwind.example")).toEqual({
      contactId: null,
      companyId: setUp.companyId,
    });
    expect(await outreachDirectory.find(workspace, "ana@gmail.com")).toBeNull();
  });

  it("CR-071 enrolling by address uses the contact's stored time zone when none is named", async () => {
    const setUp = await waitingAngle();
    const mailboxId = await mailboxFor(setUp.as);
    const sequenceId = await sequenceFor(setUp.as);
    const [contactRow] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(contacts, { where: eq(contacts.id, setUp.contactId) });
    const known = await send("POST", `/v1/sequences/${sequenceId}/enrollments`, setUp.as, {
      email: contactRow?.email ?? "",
      mailboxId,
    });
    expect(known.status).toBe(201);
    expect(await known.json()).toMatchObject({ timeZone: "America/New_York" });
    const unknown = await send("POST", `/v1/sequences/${sequenceId}/enrollments`, setUp.as, {
      email: "someone@elsewhere.example",
      mailboxId,
    });
    // CR-139: with none stored either, the enrolment is refused rather than sent on UTC hours.
    expect(await unknown.json()).toMatchObject({ error: { code: "sequence.time_zone_needed" } });
  });
});
