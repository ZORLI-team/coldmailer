// T-031: bounces are detected from delivery status reports and update
// suppression and mailbox health (AC-F025-3), with reports in the shapes
// Postfix, Gmail and Exchange write. The bounce.detected handler is
// idempotent (CL-EVENT-03) and keeps the event's ids (CL-EVENT-04).
import {
  delayedBounce,
  exchangeBounce,
  gmailBounce,
  postfixBounce,
  type BounceInput,
} from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { send } from "../send/index.ts";
import { coldEmail, sendContext } from "../send/fixtures/send.ts";
import { addressHashOf, isSuppressed } from "../suppression/index.ts";
import {
  connectedGmail,
  connectedSmtp,
  consumer,
  db,
  eventsOfType,
  gmail,
  later,
  provisionedWorkspace,
  queues,
  runHandlers,
  sendCold,
  servers,
  syncedRows,
  threadRows,
  useInbound,
  type ReadableMailbox,
  type SentCold,
} from "./fixtures/inbound.ts";

useInbound();

function reportFor(mailbox: ReadableMailbox, cold: SentCold): BounceInput {
  return {
    mailbox: mailbox.me,
    original: { messageId: cold.rfcMessageId, to: cold.to, subject: cold.subject, at: later() },
    at: later(),
  };
}

describe("bounces", () => {
  it("AC-F025-3 a Postfix report: stored in the thread, bounce.detected, the address suppressed and the mailbox paused by its bounce rate", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, postfixBounce(reportFor(mailbox, cold)).raw);
    await mailbox.read();

    const [report] = await syncedRows(workspaceId);
    const [thread] = await threadRows(workspaceId);
    expect(report).toMatchObject({ direction: "inbound", threadId: thread?.id });
    expect(thread?.originMessageId).toBe(cold.messageId);
    const recipientHash = await addressHashOf(cold.to.address);
    const detected = await eventsOfType(workspaceId, ["bounce.detected", "message.stored"]);
    expect(detected.map((event) => [event.type, event.subject, event.payload])).toEqual([
      [
        "message.stored",
        `message:${report?.id ?? ""}`,
        expect.objectContaining({ bounce: true, messageId: report?.id }),
      ],
      [
        "bounce.detected",
        `message:${cold.messageId}`,
        {
          messageId: report?.id,
          bouncedMessageId: cold.messageId,
          mailboxId: mailbox.mailboxId,
          kind: "hard",
          status: "5.1.1",
          recipientHash,
        },
      ],
    ]);
    expect(JSON.stringify(detected)).not.toContain(cold.to.address);

    expect(await isSuppressed(db(), cold.to.address)).toBe(false);
    await runHandlers(workspaceId, ["bounce.detected"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
    const suppressed = await eventsOfType(workspaceId, ["contact.suppressed"]);
    expect(suppressed.map((event) => event.payload)).toEqual([
      { addressHash: recipientHash, reason: "bounced", contactId: null },
    ]);
    const [bounceEvent] = await eventsOfType(workspaceId, ["bounce.detected"]);
    expect(suppressed[0]).toMatchObject({
      correlationId: bounceEvent?.correlationId,
      causationId: bounceEvent?.id,
    });
    expect(await mailbox.stub.pacing()).toMatchObject({
      paused: true,
      bounces: { sent: 1, bounced: 1 },
    });
    const paused = await eventsOfType(workspaceId, ["mailbox.paused"]);
    expect(paused.map((event) => event.payload)).toEqual([
      { mailboxId: mailbox.mailboxId, reason: "bounce_rate" },
    ]);

    // Nothing is sent to the address again, from any mailbox.
    const other = await connectedSmtp(workspaceId);
    const again = await send(
      sendContext(),
      coldEmail(other, { to: [{ address: cold.to.address, name: null }] }),
    );
    expect(again).toMatchObject({ outcome: "blocked", reason: "suppressed" });
  });

  it("AC-F025-3 CL-EVENT-03 the same bounce.detected delivered twice suppresses and counts once", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, exchangeBounce(reportFor(mailbox, cold)).raw);
    await mailbox.read();
    const [event] = queues
      .all()
      .filter((each) => each.workspaceId === workspaceId && each.type === "bounce.detected");
    expect(event?.payload).toMatchObject({ kind: "hard", status: "5.1.10" });
    const runtime = consumer();
    expect(await deliver(runtime, event)).toMatchObject({ acked: true });
    expect(await deliver(runtime, event)).toMatchObject({ acked: true });
    expect(await eventsOfType(workspaceId, ["contact.suppressed"])).toHaveLength(1);
    expect(await mailbox.stub.pacing()).toMatchObject({ bounces: { bounced: 1 } });
  });

  it("AC-F025-3 Gmail's Mail Delivery Subsystem report (headers only, X-Failed-Recipients) is a hard bounce", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedGmail(workspaceId);
    const cold = await sendCold(mailbox);
    await gmail.deliver(mailbox.address, gmailBounce(reportFor(mailbox, cold)).raw);
    await mailbox.read();
    const [detected] = await eventsOfType(workspaceId, ["bounce.detected"]);
    expect(detected?.payload).toMatchObject({
      bouncedMessageId: cold.messageId,
      kind: "hard",
      status: "5.1.1",
    });
    await runHandlers(workspaceId, ["bounce.detected"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
  });

  it("AC-F025-3 a delay warning is a soft bounce: recorded, nothing suppressed, the bounce rate unchanged", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, delayedBounce(reportFor(mailbox, cold)).raw);
    await mailbox.read();
    const [detected] = await eventsOfType(workspaceId, ["bounce.detected"]);
    expect(detected?.payload).toMatchObject({ kind: "soft", status: "4.4.7" });
    await runHandlers(workspaceId, ["bounce.detected"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(false);
    expect(await mailbox.stub.pacing()).toMatchObject({ paused: false, bounces: { bounced: 0 } });
  });

  it("CR-139 a policy refusal (5.7.x) is a soft bounce: it says nothing about the address", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const report = postfixBounce({ ...reportFor(mailbox, cold), status: "5.7.1" });
    await servers.deliver(mailbox.address, report.raw);
    await mailbox.read();
    const [detected] = await eventsOfType(workspaceId, ["bounce.detected"]);
    expect(detected?.payload).toMatchObject({ kind: "soft", status: "5.7.1" });
    await runHandlers(workspaceId, ["bounce.detected"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(false);
  });

  it("CR-139 a report naming someone the bounced message never went to suppresses no one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const bystander = { name: "Someone Else", address: "someone.else@elsewhere.example" };
    const forged = reportFor(mailbox, cold);
    await servers.deliver(
      mailbox.address,
      postfixBounce({ ...forged, original: { ...forged.original, to: bystander } }).raw,
    );
    await mailbox.read();
    expect(await eventsOfType(workspaceId, ["bounce.detected"])).toEqual([]);
    expect(await isSuppressed(db(), bystander.address)).toBe(false);
  });

  it("AC-F025-3 a report about mail the workspace never sent is not outreach and is skipped", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const report = postfixBounce({
      mailbox: mailbox.me,
      original: {
        messageId: "<personal-123@mail.example>",
        to: { name: "Old Friend", address: "old.friend@gone.example" },
        subject: "Long time",
        at: later(),
      },
      at: later(),
    });
    await servers.deliver(mailbox.address, report.raw);
    await mailbox.read();
    expect(await syncedRows(workspaceId)).toEqual([]);
    expect(await eventsOfType(workspaceId, ["bounce.detected"])).toEqual([]);
    expect(await eventsOfType(workspaceId, ["message.skipped"])).toHaveLength(1);
  });
});
