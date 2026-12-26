// CR-204: a campaign's contacts are counted by the server, all of them, with
// the sends that are stuck, so nothing depends on the page that is open.
import { SEND_STUCK_MINUTES } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { enrollments, messages } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  launchedCampaign,
  member,
  provisionedWorkspace,
  send,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/campaigns.ts";
import type { ContactCounts } from "./contact-counts.ts";

useReview();
useRecordedWorkflows();

describe("a campaign's contacts, counted (CR-204)", () => {
  it("CR-204 counts every contact where it is, and names the sends that are stuck", async () => {
    const { as, workspaceId, contactId, runId, campaign, mailboxId } = await launchedCampaign();
    const path = `/v1/campaigns/${campaign.id}/enrollments`;
    const counts = async () =>
      await (await send("GET", `${path}/counts`, as)).json<ContactCounts>();
    expect(await counts()).toEqual({ items: [], replied: 0, stuck: [] });

    await send("POST", `/v1/review/${contactId}/approve`, as, { runId });
    const workspace = db().forWorkspace(workspaceId);
    const [row] = await workspace.select(enrollments);
    if (row === undefined) throw new Error("not enrolled");
    for (const at of [1, 2])
      await workspace.insert(enrollments, {
        ...row,
        id: newId("enr"),
        address: `person-${String(at)}@elsewhere.example`,
        contactId: null,
        companyId: null,
        stepsSent: 1,
        lastSentAt: clock.now(),
      });
    const items = [
      { status: "active", stepsSent: 0, count: 1 },
      { status: "active", stepsSent: 1, count: 2 },
    ];
    expect(await counts()).toEqual({ items, replied: 0, stuck: [] });
    const listed = await (
      await send("GET", path, as)
    ).json<{ items: { stepsSent: number; nextAt: number | null }[] }>();
    expect(listed.items).toHaveLength(3);
    for (const each of listed.items) expect(each.nextAt).not.toBeNull();

    const key = `${row.id}:1`;
    const id = newId("msg");
    await workspace.insert(messages, {
      id,
      mailboxId,
      direction: "outbound",
      purpose: "cold",
      status: "sending",
      idempotencyKey: key,
      attempts: 1,
      rfcMessageId: `<${id.toLowerCase()}@trybrightside.example>`,
      inReplyTo: null,
      references: [],
      providerMessageId: null,
      providerThreadId: null,
      threadId: null,
      templateId: null,
      subject: "Reminders",
      fromAddress: "sam@trybrightside.example",
      addresses: { to: ["daniel@northwind.example"], cc: [] },
      rawKey: null,
      sentAt: null,
      failureCode: null,
      requestedBy: "system",
    });
    expect((await counts()).stuck).toEqual([]);
    clock.advance(SEND_STUCK_MINUTES * 60_000);
    expect(await counts()).toEqual({ items, replied: 0, stuck: [key] });
  });

  it("CR-204 another workspace's campaign is not found", async () => {
    const { campaign } = await launchedCampaign();
    const { workspaceId } = await provisionedWorkspace();
    const response = await send(
      "GET",
      `/v1/campaigns/${campaign.id}/enrollments/counts`,
      member(workspaceId),
    );
    expect(response.status).toBe(404);
  });
});
