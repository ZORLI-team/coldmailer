// CR-226: archiving a campaign gives its sequence up, and another may take it.
// Each then shows and counts only the contacts enrolled while it ran the
// sequence, a contact added by hand afterwards still shows as waiting, and an
// offer a live campaign sells is one reply drafts use.
import { MS_PER_MINUTE } from "@ce/core/time";
import { newId } from "@ce/core/ids";
import { enrollments } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  campaignOf,
  clock,
  db,
  FOOTER,
  launchedCampaign,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/campaigns.ts";
import { CONTENT } from "../offers/fixtures/offers.ts";
import type { ContactCounts } from "./contact-counts.ts";

useReview();
useRecordedWorkflows();

type SetUp = Awaited<ReturnType<typeof launchedCampaign>>;

async function enrolledNow(
  { workspaceId, sequenceId, mailboxId }: SetUp,
  ended: { status: "stopped"; stopReason: "replied" } | null = null,
) {
  const id = newId("enr");
  await db()
    .forWorkspace(workspaceId)
    .insert(enrollments, {
      id,
      sequenceId,
      sequenceVersion: 1,
      mailboxId,
      address: `${id.toLowerCase()}@elsewhere.example`,
      timeZone: "Europe/London",
      addressHash: id,
      values: { data: {}, ai: {} },
      status: "active",
      enrolledBy: "test",
      stepsSent: 0,
      rfcMessageIds: [],
      repliesSeenAt: clock.now(),
      sendAttempts: 0,
      ...ended,
    });
  return id;
}

describe("a sequence that two campaigns ran, one after the other (CR-226)", () => {
  it("CR-226 each campaign lists and counts its own contacts, answered ones apart", async () => {
    const setUp = await launchedCampaign();
    const { as, campaign: first } = setUp;
    const answered = await enrolledNow(setUp, { status: "stopped", stopReason: "replied" });
    clock.advance(MS_PER_MINUTE);
    expect((await send("POST", `/v1/campaigns/${first.id}/archive`, as)).status).toBe(200);
    clock.advance(MS_PER_MINUTE);
    const second = await campaignOf(as, {
      personaId: setUp.persona.id,
      sequenceId: setUp.sequenceId,
      mailboxIds: [setUp.mailboxId],
      footer: FOOTER,
    });
    clock.advance(MS_PER_MINUTE);
    const waiting = await enrolledNow(setUp);

    const listed = async (id: string) =>
      (
        await (
          await send("GET", `/v1/campaigns/${id}/enrollments`, as)
        ).json<{ items: { id: string; heldBy: string | null }[] }>()
      ).items;
    const counts = async (id: string) =>
      await (await send("GET", `/v1/campaigns/${id}/enrollments/counts`, as)).json<ContactCounts>();
    expect((await listed(first.id)).map(({ id }) => id)).toEqual([answered]);
    expect(await counts(first.id)).toMatchObject({
      items: [{ status: "stopped", count: 1 }],
      replied: 1,
    });
    // The second is a draft, so its contact waits for the launch.
    expect(await listed(second.id)).toMatchObject([{ id: waiting, heldBy: "draft" }]);
    expect(await counts(second.id)).toMatchObject({
      items: [{ status: "active", count: 1 }],
      replied: 0,
    });
  });

  it("CR-226 a contact added after the campaign was archived is on the schedule", async () => {
    const setUp = await launchedCampaign();
    clock.advance(MS_PER_MINUTE);
    await send("POST", `/v1/campaigns/${setUp.campaign.id}/archive`, setUp.as);
    clock.advance(MS_PER_MINUTE);
    const id = await enrolledNow(setUp);
    const answer = await send("GET", "/v1/send-queue/schedule", setUp.as);
    expect(answer.status, await answer.clone().text()).toBe(200);
    expect(await answer.json()).toMatchObject({ items: [{ enrollmentId: id, campaignId: null }] });
  });

  it("CR-226 reply drafts use the offer that a running campaign sells, not only the oldest", async () => {
    const setUp = await launchedCampaign();
    const offerCalled = async (name: string) =>
      (
        await (
          await send("POST", "/v1/offers", setUp.as, { ...CONTENT, name })
        ).json<{ id: string }>()
      ).id;
    await offerCalled("The oldest one here");
    const sold = await offerCalled("The one a campaign sells");
    const used = async () =>
      (await (await send("GET", `/v1/offers/${sold}`, setUp.as)).json<{ usedForDrafts: boolean }>())
        .usedForDrafts;
    const campaign = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      offerId: sold,
      sequenceId: await sequenceFor(setUp.as),
      mailboxIds: [setUp.mailboxId],
      footer: FOOTER,
    });
    expect(await used()).toBe(false);
    await send("POST", `/v1/campaigns/${campaign.id}/launch`, setUp.as);
    expect(await used()).toBe(true);
  });
});
