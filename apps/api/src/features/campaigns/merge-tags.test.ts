// CR-164: a campaign with no footer of its own launches with the
// workspace's, and does not launch while a merge tag its emails need has no
// value.
import { eq, settings } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  campaignOf,
  db,
  domainIn,
  mailboxFor,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

describe("a campaign's footer and merge tags", () => {
  it("CR-164 the workspace's footer is used when a campaign has none, and an empty merge tag stops the launch", async () => {
    const setUp = await waitingAngle();
    await domainIn(setUp.workspaceId);
    const mailboxId = await mailboxFor(setUp.as);
    const sequenceId = await sequenceFor(
      setUp.as,
      "Hi {{first_name}},\n\n{{ai:opener}} I am {{sender_title}} at {{our_company}}.",
    );
    const draft = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId,
      mailboxIds: [mailboxId],
    });
    expect(draft).toMatchObject({ footer: null, ready: false });
    expect(draft.checks.filter((each) => !each.ok)).toEqual([
      expect.objectContaining({ problem: "tags_empty", mailboxId: null, slots: ["our_company"] }),
      expect.objectContaining({ problem: "tags_empty", mailboxId, slots: ["sender_title"] }),
    ]);
    const saved = await send("PUT", `/v1/mailboxes/${mailboxId}/sender-details`, setUp.as, {
      name: "",
      title: "Founder",
      phone: "",
      bookingLink: "",
      tags: [],
    });
    expect(saved.status).toBe(200);
    await db()
      .forWorkspace(setUp.workspaceId)
      .insert(settings, {
        section: "company_details",
        value: { name: "Brightside", email: "", phone: "", website: "", tags: [] },
        updatedBy: null,
      });
    const launched = await send("POST", `/v1/campaigns/${draft.id}/launch`, setUp.as);
    expect(launched.status).toBe(200);
    // A launched campaign may drop its own footer only while the workspace has one.
    await db()
      .forWorkspace(setUp.workspaceId)
      .delete(settings, eq(settings.section, "compliance_footer"));
    const bare = await send("PUT", `/v1/campaigns/${draft.id}`, setUp.as, { footer: null });
    expect(bare.status).toBeGreaterThanOrEqual(400);
  });
});
