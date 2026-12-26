// CR-210: a sequence can serve another campaign once the first is archived
// (CR-123, FLOW-8). Each campaign then lists and counts its own contacts.
import { newId } from "@ce/core/ids";
import { campaigns, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  launchedCampaign,
  send,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/campaigns.ts";
import type { ContactCounts } from "./contact-counts.ts";

useReview();
useRecordedWorkflows();

const DAY = 86_400_000;

describe("a sequence used by two campaigns (CR-210)", () => {
  it("CR-210 each campaign shows only the people it enrolled", async () => {
    const { as, workspaceId, contactId, runId, campaign } = await launchedCampaign();
    await send("POST", `/v1/review/${contactId}/approve`, as, { runId });
    const workspace = db().forWorkspace(workspaceId);
    const [old] = await workspace.select(campaigns);
    const [first] = await workspace.select(enrollments);
    if (old === undefined || first === undefined) throw new Error("not enrolled");

    clock.advance(DAY);
    await workspace.update(
      campaigns,
      { status: "archived", archivedAt: clock.now(), archivedBy: "usr_owner" },
      eq(campaigns.id, old.id),
    );
    clock.advance(DAY);
    const next = newId("cmp");
    await workspace.insert(campaigns, { ...old, id: next, name: "Second round" });
    clock.advance(DAY);
    const second = newId("enr");
    await workspace.insert(enrollments, {
      ...first,
      id: second,
      address: "second@elsewhere.example",
      contactId: null,
      companyId: null,
    });

    for (const [id, enrolment] of [
      [campaign.id, first.id],
      [next, second],
    ] as const) {
      const path = `/v1/campaigns/${id}/enrollments`;
      const page = await (await send("GET", path, as)).json<{ items: { id: string }[] }>();
      expect(page.items.map((item) => item.id)).toEqual([enrolment]);
      const counts = await (await send("GET", `${path}/counts`, as)).json<ContactCounts>();
      expect(counts.items).toEqual([expect.objectContaining({ count: 1 })]);
    }
    const people = await (
      await send("GET", "/v1/places?stage=queued&stage=in_sequence", as)
    ).json<{ items: { enrollmentId: string; campaignId: string }[] }>();
    expect(people.items.map((item) => [item.enrollmentId, item.campaignId])).toEqual(
      expect.arrayContaining([
        [first.id, campaign.id],
        [second, next],
      ]),
    );
    const states = `/v1/campaigns?status=active&status=paused&include=total`;
    expect(await (await send("GET", states, as)).json()).toMatchObject({
      items: [{ id: next }],
      total: 1,
    });
  });
});
