// CR-186: Review shows the first email as the campaign sends it. A campaign's
// sequence may word its own first email around the texts written for the
// person, and a person must not approve one email and have another one sent.
import { describe, expect, it } from "vitest";
import { campaignOf, FOOTER, launchedCampaign } from "../campaigns/fixtures/campaigns.ts";
import {
  personaOf,
  send,
  sequenceFor,
  SLOTS,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

interface Item {
  email: { subject: string; body: string };
  sentBy: { campaignId: string; name: string; otherSubjects: string[] } | null;
  claims: { text: string }[];
}
type SetUp = Awaited<ReturnType<typeof launchedCampaign>>;

const OWN =
  "Hi {{first_name}} at {{company}},\n\n{{ai:bridge}}\n\nWorth a look?\n\n{{sender_name}}";

const read = (setUp: Pick<SetUp, "as" | "contactId">, campaignId?: string) =>
  send(
    "GET",
    `/v1/review/${setUp.contactId}${campaignId === undefined ? "" : `?campaignId=${campaignId}`}`,
    setUp.as,
  );

async function secondCampaign(setUp: SetUp, subjects: string[]) {
  return await campaignOf(setUp.as, {
    name: "Shorter words",
    personaId: setUp.persona.id,
    sequenceId: await sequenceFor(setUp.as, OWN),
    mailboxIds: [setUp.mailboxId],
    subjects,
    footer: FOOTER,
  });
}

describe("the first email in Review", () => {
  it("CR-186 is worded by the running campaign, and by the one asked for", async () => {
    const setUp = await launchedCampaign();
    const other = await secondCampaign(setUp, ["Late invoices at {{company}}", "{{ai:subject}}"]);

    const running = await (await read(setUp)).json<Item>();
    expect(running.sentBy).toEqual({
      campaignId: setUp.campaign.id,
      name: "Agency finance leads",
      otherSubjects: [],
    });
    expect(running.email.body).toContain(SLOTS.opener);

    const asked = await (await read(setUp, other.id)).json<Item>();
    expect(asked.email).toEqual({
      subject: "Late invoices at Northwind Studio",
      body: `Hi Daniel at Northwind Studio,\n\n${SLOTS.bridge}\n\nWorth a look?\n\nSam`,
    });
    expect(asked.sentBy?.otherSubjects).toEqual([SLOTS.subject]);
    // The claim in the sentence this campaign leaves out is not shown as if it were sent.
    expect([running.claims.length, asked.claims.length]).toEqual([1, 0]);
  });

  it("CR-186 stays the email of the campaign it was approved for", async () => {
    const setUp = await launchedCampaign();
    const other = await secondCampaign(setUp, []);
    const { runId } = await (await read(setUp)).json<{ runId: string }>();
    const body = { runId, campaignId: other.id };
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, body);
    expect(approved.status).toBe(200);
    expect((await (await read(setUp)).json<Item>()).sentBy?.campaignId).toBe(other.id);
  });

  it("CR-186 refuses to show it for another persona's campaign", async () => {
    const setUp = await launchedCampaign();
    const persona = await personaOf(setUp.as);
    const { id } = await campaignOf(setUp.as, {
      personaId: persona.id,
      sequenceId: await sequenceFor(setUp.as),
    });
    const refused = await read(setUp, id);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect((await refused.json<{ error: { code: string } }>()).error.code).toBe(
      "campaign.none_for_persona",
    );
  });
});
