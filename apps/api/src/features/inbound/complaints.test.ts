// CR-169: spam complaint reports (ARF) suppress the person who complained and
// count against the mailbox and domain that wrote to them; spam-filter
// refusals and full mailboxes count without suppressing anyone. Handlers are
// idempotent (CL-EVENT-03). Fake mail servers only.
import { complaintReport, postfixBounce } from "@ce/testing/fixtures/mime";
import { deliveryProblems } from "@ce/db";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { deliveryByDomain } from "../deliverability/index.ts";
import { addressHashOf, isSuppressed } from "../suppression/index.ts";
import {
  clock,
  connectedSmtp,
  consumer,
  db,
  eventsOfType,
  later,
  provisionedWorkspace,
  queues,
  runHandlers,
  sendCold,
  servers,
  syncedRows,
  useInbound,
  type ReadableMailbox,
  type SentCold,
} from "./fixtures/inbound.ts";

useInbound();

function reportOf(mailbox: ReadableMailbox, cold: SentCold) {
  return {
    mailbox: mailbox.me,
    original: { messageId: cold.rfcMessageId, to: cold.to, subject: cold.subject, at: later() },
    at: later(),
  };
}

async function setup() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  return { workspaceId, mailbox, cold: await sendCold(mailbox) };
}

describe("spam complaints", () => {
  it("CR-169 a report in another mailbox suppresses the person and counts against the sender, once", async () => {
    const { workspaceId, mailbox, cold } = await setup();
    const reports = await connectedSmtp(workspaceId);
    const { raw } = complaintReport({
      ...reportOf(mailbox, cold),
      recipient: cold.to.address.toUpperCase(),
    });
    await servers.deliver(reports.address, raw);
    await reports.read();
    const received = await eventsOfType(workspaceId, ["complaint.received"]);
    const recipientHash = await addressHashOf(cold.to.address);
    expect(received.map((event) => event.payload)).toEqual([
      {
        complainedMessageId: cold.messageId,
        mailboxId: mailbox.mailboxId,
        feedbackType: "abuse",
        recipientHash,
      },
    ]);
    // The report is no conversation: it is never stored.
    expect(await syncedRows(workspaceId)).toEqual([]);

    const [event] = queues
      .all()
      .filter((each) => each.workspaceId === workspaceId && each.type === "complaint.received");
    const runtime = consumer();
    expect(await deliver(runtime, event)).toMatchObject({ acked: true });
    expect(await deliver(runtime, event)).toMatchObject({ acked: true });
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
    const suppressed = await eventsOfType(workspaceId, ["contact.suppressed"]);
    expect(suppressed.map((each) => each.payload)).toEqual([
      { addressHash: recipientHash, reason: "complained", contactId: null },
    ]);
    // One report alone never pauses a mailbox (COMPLAINT_PAUSE_MIN).
    expect(await mailbox.stub.pacing()).toMatchObject({ paused: false, complaints: 1 });
    const delivery = await deliveryByDomain(db(), workspaceId, clock.now());
    expect(delivery.get(mailbox.domain)).toMatchObject({ sent: 1, complained: 1, refused: 0 });

    // The same report again changes nothing.
    await servers.deliver(reports.address, raw);
    await reports.read();
    expect(await eventsOfType(workspaceId, ["complaint.received"])).toHaveLength(1);
  });

  it("CR-169 a provider that hides who complained still names a person written to alone", async () => {
    const { workspaceId, mailbox, cold } = await setup();
    const { raw } = complaintReport({ ...reportOf(mailbox, cold), recipient: null });
    await servers.deliver(mailbox.address, raw);
    await mailbox.read();
    await runHandlers(workspaceId, ["complaint.received"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
  });

  it.each(["not-spam", "auth-failure"])(
    "CR-169 %s feedback is no complaint",
    async (feedbackType) => {
      const { workspaceId, mailbox, cold } = await setup();
      const { raw } = complaintReport({
        ...reportOf(mailbox, cold),
        recipient: cold.to.address,
        feedbackType,
      });
      await servers.deliver(mailbox.address, raw);
      await mailbox.read();
      expect(await eventsOfType(workspaceId, ["complaint.received"])).toEqual([]);
    },
  );

  it("CR-169 a report about mail the workspace never sent suppresses no one", async () => {
    const { workspaceId, mailbox, cold } = await setup();
    const report = reportOf(mailbox, cold);
    const { raw } = complaintReport({
      ...report,
      original: { ...report.original, messageId: "<someone-elses@mail.example>" },
      recipient: cold.to.address,
    });
    await servers.deliver(mailbox.address, raw);
    await mailbox.read();
    expect(await eventsOfType(workspaceId, ["complaint.received"])).toEqual([]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(false);
  });
});

describe("refusals and soft bounces", () => {
  it.each([
    ["5.7.1", "Refused by policy", "refused", "5.7.1", 1],
    ["5.0.0", "Message blocked: listed by Spamhaus", "refused", "5.7.0", 1],
    ["5.7.133", "Only senders in the organization", "soft_bounced", "5.7.133", 0],
    ["5.2.2", "Mailbox full", "soft_bounced", "5.2.2", 0],
    ["5.4.5", "Daily user sending limit exceeded", "soft_bounced", "5.4.5", 0],
  ])(
    "CR-169 %s (%s) is kept as %s and suppresses no one",
    async (given, why, problem, status, refused) => {
      const { workspaceId, mailbox, cold } = await setup();
      const report = postfixBounce({ ...reportOf(mailbox, cold), status: given });
      const raw = report.raw.replace(
        /(Diagnostic-Code: smtp; 550 \S+ ).*\r\n.*User unknown/u,
        `$1${why}`,
      );
      expect(raw).toContain(why);
      await servers.deliver(mailbox.address, raw);
      await mailbox.read();
      await runHandlers(workspaceId, ["bounce.detected"]);
      expect(await isSuppressed(db(), cold.to.address)).toBe(false);
      const kept = await db().forWorkspace(workspaceId).select(deliveryProblems);
      expect(kept).toMatchObject([
        { messageId: cold.messageId, domain: mailbox.domain, problem, status },
      ]);
      expect(await mailbox.stub.pacing()).toMatchObject({
        paused: false,
        refused,
        bounces: { bounced: 0 },
      });
    },
  );
});
