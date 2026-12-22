// CR-157 (AC-F013-2): a mailbox stays shared while a campaign has it in its
// pool, and can be made private once every such campaign is archived.
import { describe, expect, it } from "vitest";
import {
  campaignOf,
  FOOTER,
  mailboxFor,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

describe("making a campaign's mailbox private", () => {
  it("AC-F013-2 CR-157 is refused while a campaign uses it, and works once the campaign is archived", async () => {
    const setUp = await waitingAngle();
    const mailboxId = await mailboxFor(setUp.as, "shared");
    const campaign = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: await sequenceFor(setUp.as),
      mailboxIds: [mailboxId],
      footer: FOOTER,
    });
    const makePrivate = () =>
      send("PUT", `/v1/resources/mailbox/${mailboxId}/scope`, setUp.as, { scope: "personal" });

    const refused = await makePrivate();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "ownership.in_use", details: { usedBy: [`campaigns:${campaign.id}`] } },
    });

    expect((await send("POST", `/v1/campaigns/${campaign.id}/archive`, setUp.as)).status).toBe(200);
    const done = await makePrivate();
    expect(done.status, await done.clone().text()).toBe(200);
    expect(await done.json()).toMatchObject({ resource: { scope: "personal" } });
  });
});
