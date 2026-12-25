// CR-197: a person approves the follow-ups written for someone together with
// the first email. One the campaign asks for and nobody wrote keeps the
// approval back until the person writes it.
import { enrollments } from "@ce/db";
import { describe, expect, it } from "vitest";
import { campaignOf, FOOTER } from "../campaigns/fixtures/campaigns.ts";
import {
  db,
  mailboxFor,
  send,
  sequenceFor,
  SLOTS,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

const TEXT = "Who sends the reminders until the new person starts?";

interface Item {
  aiSlots: string[];
  slots: Record<string, string>;
  followUps: { body: string }[];
}

async function setUpWith(extraSlots: Record<string, string> = {}) {
  const setUp = await waitingAngle({ extraSlots });
  const sequenceId = await sequenceFor(setUp.as, undefined, [
    "Hi {{first_name}},\n\n{{ai:follow_up_1}}",
  ]);
  const campaign = await campaignOf(setUp.as, {
    personaId: setUp.persona.id,
    sequenceId,
    mailboxIds: [await mailboxFor(setUp.as)],
    footer: FOOTER,
  });
  const path = `/v1/review/${setUp.contactId}`;
  return {
    ...setUp,
    read: async () => await (await send("GET", path, setUp.as)).json<Item>(),
    edit: (slots: Record<string, string>) =>
      send("PUT", `${path}/email`, setUp.as, { runId: setUp.runId, slots }),
    approve: (more: Record<string, unknown> = {}) =>
      send("POST", `${path}/approve`, setUp.as, {
        runId: setUp.runId,
        campaignId: campaign.id,
        ...more,
      }),
  };
}

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

describe("follow-ups in Review", () => {
  it("CR-197 are shown under the first email and sent as they were approved", async () => {
    const setUp = await setUpWith({ follow_up_1: TEXT });
    expect((await setUp.read()).followUps).toMatchObject([{ body: `Hi Daniel,\n\n${TEXT}` }]);
    const approved = await setUp.approve();
    expect(approved.status, await approved.clone().text()).toBe(200);
    expect(await approved.json()).toMatchObject({ edited: false });
    const [row] = await db().forWorkspace(setUp.workspaceId).select(enrollments);
    expect(row?.values.ai).toEqual({ ...SLOTS, follow_up_1: TEXT });
  });

  it("CR-197 one nobody wrote holds the approval until the person writes it", async () => {
    const setUp = await setUpWith();
    expect((await setUp.read()).aiSlots).toContain("follow_up_1");
    expect(await codeOf(await setUp.approve())).toBe("review.sequence_slots_missing");
    const approved = await setUp.approve({ slots: { follow_up_1: TEXT } });
    expect(await approved.json()).toMatchObject({ edited: true });
  });

  it("CR-197 one changed before approval is checked as the first email is", async () => {
    const setUp = await setUpWith({ follow_up_1: TEXT });
    expect(await codeOf(await setUp.edit({ follow_up_1: "It saves 37 hours." }))).toBe(
      "review.figure_unsupported",
    );
    expect(await codeOf(await setUp.edit({ follow_up_1: "word ".repeat(100) }))).toBe(
      "template.lint_failed",
    );
    expect(await codeOf(await setUp.edit({ follow_up_1: " " }))).toBe("template.slot_empty");
    const edited = await setUp.edit({ follow_up_1: "Who sends them today?" });
    expect((await edited.json<Item>()).followUps[0]?.body).toContain("Who sends them today?");
  });
});
