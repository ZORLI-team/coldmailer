// CR-139: a campaign's pool may hold a teammate's own mailbox, which its
// owner put there. Another member saving the pool again keeps it, and who
// added it; adding someone else's own mailbox is still refused.
import { campaignMailboxes, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  campaignOf,
  db,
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

describe("a campaign's pool", () => {
  it("CR-139 keeps a teammate's own mailbox when another member saves it", async () => {
    const setUp = await waitingAngle();
    const theirs = await mailboxFor(setUp.as, "personal");
    const campaign = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: await sequenceFor(setUp.as),
      mailboxIds: [theirs],
      footer: FOOTER,
    });
    const colleague = { ...setUp.as, userId: `colleague-${crypto.randomUUID()}` };
    const saved = await send("PUT", `/v1/campaigns/${campaign.id}`, colleague, {
      name: "Renamed",
      mailboxIds: [theirs],
    });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const pool = await db()
      .forWorkspace(setUp.workspaceId)
      .select(campaignMailboxes, { where: eq(campaignMailboxes.campaignId, campaign.id) });
    expect(pool).toMatchObject([{ mailboxId: theirs, addedBy: setUp.as.userId }]);
    const another = await mailboxFor(setUp.as, "personal");
    const added = await send("PUT", `/v1/campaigns/${campaign.id}`, colleague, {
      mailboxIds: [theirs, another],
    });
    expect(added.status).toBe(403);
    expect((await added.json<{ error: { code: string } }>()).error.code).toBe(
      "campaign.mailbox_not_allowed",
    );
  });
});
