// T-033, CR-185, CR-186: triage in the Workers pool, from a prospect's reply
// read through the mailbox's coordinator to the triage row and its events:
// what no rule labels is left to an agent, or to a person where agents do
// not read replies (AC-F027-3), and a label sets the intent table's actions
// (AC-F027-2, AC-F027-4). Header rules (AC-F027-1): automatic.test.ts.
import { getEvent } from "@ce/core/events";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { labelAs, OWNER, runHandlers, useDrafting } from "../drafting/fixtures/drafting.ts";
import { consumer } from "../inbound/fixtures/inbound.ts";
import { addressHashOf, isSuppressed } from "../suppression/index.ts";
import { rowsOf, switchOff } from "../tasks/fixtures/tasks-api.ts";
import {
  connectedSmtp,
  db,
  eventsOfType,
  later,
  provisionedWorkspace,
  queues,
  replyTo,
  sendCold,
  triageRows,
} from "./fixtures/triage.ts";

useDrafting();

async function repliedThread(text = "Sounds good. What does it cost for twelve people?") {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const cold = await sendCold(mailbox);
  later();
  await replyTo(mailbox, cold, text, { quote: "Hi Priya, are you hiring a billing coordinator?" });
  return { workspaceId, mailbox, cold };
}

const TRIAGE_EVENTS = ["triage.completed", "triage.needs_review"];

describe("triage of a reply", () => {
  it("AC-F027-3 a reply no rule labels is left to an agent, and nothing runs until it is read", async () => {
    const { workspaceId, mailbox, cold } = await repliedThread("Hmm, maybe stop?");
    const [stored] = await runHandlers(workspaceId, ["message.stored"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(false);
    const [row] = await triageRows(workspaceId);
    expect(row).toMatchObject({
      messageId: stored?.payload.messageId,
      threadId: stored?.payload.threadId,
      status: "needs_review",
      reviewReason: "agent",
      intent: "unsubscribe",
      confidence: null,
      source: null,
      actions: [],
    });
    const events = await eventsOfType(workspaceId, [...TRIAGE_EVENTS, "contact.suppressed"]);
    expect(events.map((event) => [event.type, event.subject, event.payload])).toEqual([
      [
        "triage.needs_review",
        `message:${row?.messageId ?? ""}`,
        {
          messageId: row?.messageId,
          threadId: row?.threadId,
          mailboxId: mailbox.mailboxId,
          contactId: null,
          companyId: null,
          reason: "agent",
          intent: "unsubscribe",
          confidence: null,
        },
      ],
    ]);
    // CL-EVENT-04: the follow-up keeps the chain's correlation and names its cause.
    expect(events[0]).toMatchObject({
      correlationId: stored?.correlationId,
      causationId: stored?.id,
    });
  });

  it("CR-186 with the task type switched off a person picks the label", async () => {
    const { workspaceId } = await repliedThread();
    await switchOff({ workspaceId, userId: OWNER }, "read_reply");
    await runHandlers(workspaceId, ["message.stored"]);
    expect((await triageRows(workspaceId))[0]).toMatchObject({
      status: "needs_review",
      reviewReason: "person",
      intent: null,
    });
    expect(await rowsOf(workspaceId)).toEqual([]);
  });

  it("AC-F027-2 AC-F027-4 an interested reply is labelled, stored and announced with its actions", async () => {
    const { workspaceId, mailbox } = await repliedThread();
    labelAs({ summary: "Wants pricing.", questions: ["What does it cost?"] });
    await runHandlers(workspaceId, ["message.stored"]);
    const [row] = await triageRows(workspaceId);
    expect(row).toMatchObject({
      status: "completed",
      intent: "interested",
      confidence: null,
      source: "agent",
      reviewReason: null,
      summary: "Wants pricing.",
      details: { questions: ["What does it cost?"], returnDate: null, followUpDate: null },
      actions: ["stop_company", "notify_owner"],
    });
    const [event] = await eventsOfType(workspaceId, ["triage.completed"]);
    expect(event?.payload).toEqual({
      messageId: row?.messageId,
      threadId: row?.threadId,
      mailboxId: mailbox.mailboxId,
      contactId: null,
      companyId: null,
      intent: "interested",
      confidence: null,
      source: "agent",
      actions: ["stop_company", "notify_owner"],
      reply: "full",
      resumeOn: null,
      followUpOn: null,
    });
    // CL-EVENT-02: the payload passes the catalog and carries no text.
    expect(getEvent("triage.completed", 1).schema.safeParse(event?.payload).success).toBe(true);
    expect(JSON.stringify(event)).not.toContain("cost");
  });

  it("CL-EVENT-03 a redelivered event triages once", async () => {
    const { workspaceId } = await repliedThread();
    const [stored] = queues
      .all()
      .filter((event) => event.workspaceId === workspaceId && event.type === "message.stored");
    expect(await deliver(consumer(), stored)).toMatchObject({ acked: true });
    expect(await deliver(consumer(), stored)).toMatchObject({ acked: true });
    expect(await triageRows(workspaceId)).toHaveLength(1);
    expect(await eventsOfType(workspaceId, TRIAGE_EVENTS)).toHaveLength(1);
  });
});

describe("actions of a label", () => {
  it("AC-F027-4 an unsubscribe reply suppresses the sender everywhere and stops the contact", async () => {
    const { workspaceId, cold } = await repliedThread("I would rather we left it there for good.");
    labelAs({ intent: "unsubscribe", questions: [] });
    const [stored] = await runHandlers(workspaceId, ["message.stored"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
    const addressHash = await addressHashOf(cold.to.address);
    const events = await eventsOfType(workspaceId, [
      "unsubscribe.received",
      "contact.suppressed",
      "triage.completed",
    ]);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      [
        "unsubscribe.received",
        { addressHash, source: "reply", messageId: stored?.payload.messageId },
      ],
      ["contact.suppressed", { addressHash, reason: "unsubscribed", contactId: null }],
      [
        "triage.completed",
        expect.objectContaining({
          intent: "unsubscribe",
          actions: ["suppress", "stop_contact"],
          reply: "none",
        }),
      ],
    ]);
  });

  it("CR-164 a plain request to stop is honoured with no one asked, and one that only looks like it is not", async () => {
    const { workspaceId, cold } = await repliedThread("Hi Sam,\n\nPlease don't email me again.");
    await runHandlers(workspaceId, ["message.stored"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
    expect(await rowsOf(workspaceId)).toEqual([]);
    expect((await triageRows(workspaceId))[0]).toMatchObject({
      status: "completed",
      intent: "unsubscribe",
      source: "rules",
      actions: ["suppress", "stop_contact"],
      promptVersion: null,
    });

    const other = await repliedThread("Don't email me, call me instead.");
    await runHandlers(other.workspaceId, ["message.stored"]);
    expect((await triageRows(other.workspaceId))[0]).toMatchObject({ reviewReason: "agent" });
    expect(await isSuppressed(db(), other.cold.to.address)).toBe(false);
  });

  it("AC-F027-4 a referral and a not-now reply carry their actions and dates", async () => {
    const { workspaceId } = await repliedThread("Not my area, talk to Arjun (arjun@example.com).");
    labelAs({ intent: "referral", questions: [] });
    await runHandlers(workspaceId, ["message.stored"]);
    const [event] = await eventsOfType(workspaceId, ["triage.completed"]);
    expect(event?.payload).toMatchObject({
      actions: ["stop_contact", "create_referral"],
      reply: "short",
    });

    const notYet = await repliedThread("Not now, try me in March.");
    labelAs({ intent: "not_now", date: "2027-03-01", questions: [] });
    await runHandlers(notYet.workspaceId, ["message.stored"]);
    const [notNow] = await eventsOfType(notYet.workspaceId, ["triage.completed"]);
    expect(notNow?.payload).toMatchObject({
      actions: ["stop_contact", "follow_up"],
      followUpOn: "2027-03-01",
      reply: "short",
    });
  });
});
