// T-053 step 7 (CR-049, CR-056): a message left `sending` longer than
// SEND_STUCK_MINUTES shows as Needs a look, on its enrolment and by its
// keys, until a person marks it sent or failed. Reading needs
// threads.read_shared; settling campaigns.launch.
import { SEND_STUCK_MINUTES } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import { eq, messages } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  eventsOf,
  launchedCampaign,
  send,
  useRecordedWorkflows,
  useReview,
} from "../campaigns/fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

async function claimed(workspaceId: Id<"ws">, mailboxId: string, key: string) {
  const id = newId("msg");
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).insert(messages, {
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
      subject: "Reminders for Northwind",
      fromAddress: "sam@trybrightside.example",
      addresses: { to: ["daniel@northwind.example"], cc: [] },
      rawKey: null,
      sentAt: null,
      failureCode: null,
      requestedBy: "system",
    }),
  ]);
  return id;
}

describe("stuck sends", () => {
  it("CR-049 a message sending past SEND_STUCK_MINUTES needs a look until a person settles it", async () => {
    const setUp = await launchedCampaign();
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    const { enrollmentId } = await approved.json<{ enrollmentId: string }>();
    const key = `${enrollmentId}:1`;
    const messageId = await claimed(setUp.workspaceId, setUp.mailboxId, key);
    const early = await send("POST", `/v1/sends/${messageId}/settle`, setUp.as, {
      outcome: "sent",
    });
    expect(early.status).toBe(409);
    expect(await (await send("GET", `/v1/sends/stuck?keys=${key}`, setUp.as)).json()).toEqual({
      items: [],
    });

    clock.advance(SEND_STUCK_MINUTES * MS_PER_MINUTE);
    const listed = await send("GET", `/v1/sends/stuck?keys=${key}`, setUp.as);
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({
      items: [
        {
          id: messageId,
          idempotencyKey: key,
          status: "sending",
          purpose: "cold",
          // CR-226: which email it is.
          mailboxAddress: expect.stringContaining("@") as string,
          to: expect.any(Array) as string[],
        },
      ],
    });
    const enrolments = await send(
      "GET",
      `/v1/campaigns/${setUp.campaign.id}/enrollments`,
      setUp.as,
    );
    expect(await enrolments.json()).toMatchObject({
      items: [{ id: enrollmentId, needsALook: true }],
    });

    const failed = await send("POST", `/v1/sends/${messageId}/settle`, setUp.as, {
      outcome: "failed",
    });
    expect(failed.status).toBe(200);
    expect(await failed.json()).toMatchObject({ id: messageId, status: "failed" });
    expect(await eventsOf(setUp.workspaceId, "send.failed")).toMatchObject([
      { payload: { messageId, code: "send.marked_failed", retryable: false } },
    ]);
    const again = await send("POST", `/v1/sends/${messageId}/settle`, setUp.as, {
      outcome: "sent",
    });
    expect(again.status).toBe(409);
    const after = await send("GET", `/v1/campaigns/${setUp.campaign.id}/enrollments`, setUp.as);
    expect(await after.json()).toMatchObject({ items: [{ needsALook: false }] });
  });

  it("CR-056 marking a stuck message sent announces it sent", async () => {
    const setUp = await launchedCampaign();
    const messageId = await claimed(setUp.workspaceId, setUp.mailboxId, `${newId("drf")}:1`);
    clock.advance(SEND_STUCK_MINUTES * MS_PER_MINUTE);
    const sent = await send("POST", `/v1/sends/${messageId}/settle`, setUp.as, { outcome: "sent" });
    expect(await sent.json()).toMatchObject({ status: "sent" });
    expect(await eventsOf(setUp.workspaceId, "message.sent")).toMatchObject([
      { actor: setUp.as.userId, payload: { messageId, purpose: "cold", threadId: null } },
    ]);
  });

  it("CR-139 a retry claimed again a moment ago is not stuck, however old the message", async () => {
    const setUp = await launchedCampaign();
    const key = `${newId("drf")}:1`;
    const messageId = await claimed(setUp.workspaceId, setUp.mailboxId, key);
    clock.advance(SEND_STUCK_MINUTES * MS_PER_MINUTE);
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(messages, { attempts: 2 }, eq(messages.id, messageId)),
    ]);
    expect(await (await send("GET", `/v1/sends/stuck?keys=${key}`, setUp.as)).json()).toEqual({
      items: [],
    });
    const early = await send("POST", `/v1/sends/${messageId}/settle`, setUp.as, {
      outcome: "failed",
    });
    expect(early.status).toBe(409);
  });

  it("CL-SEC-01 reading needs threads.read_shared and settling campaigns.launch", async () => {
    const setUp = await launchedCampaign();
    const reading = { ...setUp.as, deny: "threads.read_shared" as const };
    expect((await send("GET", "/v1/sends/stuck?keys=x", reading)).status).toBe(403);
    const settling = { ...setUp.as, deny: "campaigns.launch" as const };
    const refused = await send("POST", `/v1/sends/${newId("msg")}/settle`, settling, {
      outcome: "sent",
    });
    expect(refused.status).toBe(403);
    const missing = await send("POST", `/v1/sends/${newId("msg")}/settle`, setUp.as, {
      outcome: "sent",
    });
    expect(missing.status).toBe(404);
  });
});
