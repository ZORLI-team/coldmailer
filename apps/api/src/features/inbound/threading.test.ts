// T-031 step 2: replies find their thread by In-Reply-To and References,
// then the provider's thread id, then sender plus subject (AC-F025-2), with
// real-world MIME from Gmail, Outlook and Apple Mail, forwards and Cc.
// Local D1 and R2, the fake SMTP and IMAP servers and the fake Gmail.
import {
  forward,
  forwardReply,
  gmailReply,
  headerlessReply,
  newMessage,
  outlookReply,
} from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { ingest } from "./ingest.ts";
import {
  connectedGmail,
  connectedSmtp,
  eventsOfType,
  ingestContext,
  later,
  provisionedWorkspace,
  runHandlers,
  sendCold,
  servers,
  syncedRows,
  threadRows,
  useInbound,
} from "./fixtures/inbound.ts";

useInbound();

const COLLEAGUE = { name: "Arjun Mehta", address: "arjun.mehta@northwind.example" };

describe("thread matching", () => {
  it("AC-F025-2 a Gmail reply joins the cold email's thread by In-Reply-To; the sent message opened it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const [opened] = await threadRows(workspaceId);
    expect(opened).toMatchObject({ originMessageId: cold.messageId, startedBy: "us" });

    const reply = gmailReply({
      from: cold.to,
      to: mailbox.me,
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Interesting. Does it work with QuickBooks Online?",
      quote: "Worth a short call next week?",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();

    const [stored] = await syncedRows(workspaceId);
    expect(stored).toMatchObject({
      direction: "inbound",
      status: "received",
      rfcMessageId: reply.messageId,
      inReplyTo: cold.rfcMessageId,
      threadId: opened?.id,
      fromAddress: cold.to.address,
      subject: `Re: ${cold.subject}`,
    });
    expect(await threadRows(workspaceId)).toHaveLength(1);
    const matched = await eventsOfType(workspaceId, ["thread.matched"]);
    expect(matched.map((event) => event.payload)).toEqual([
      expect.objectContaining({ messageId: cold.messageId, rule: "new_thread" }),
      expect.objectContaining({ messageId: stored?.id, rule: "references", threadId: opened?.id }),
    ]);
  });

  it("AC-F025-2 a reply that arrives before the sent message was threaded opens the thread on the cold email", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const reply = outlookReply({
      from: cold.to,
      to: mailbox.me,
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Not my area, sorry.",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [thread] = await threadRows(workspaceId);
    expect(thread).toMatchObject({ originMessageId: cold.messageId, startedBy: "us" });
    const [stored] = await syncedRows(workspaceId);
    expect(stored?.threadId).toBe(thread?.id);
    expect(stored?.subject).toBe(`RE: ${cold.subject}`);

    // The message.sent handler then finds the cold email already threaded.
    await runHandlers(workspaceId, ["message.sent"]);
    expect(await threadRows(workspaceId)).toHaveLength(1);
  });

  it("AC-F025-2 a colleague's reply to a forward the mailbox never saw joins by References", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const forwarded = forward({
      from: cold.to,
      to: COLLEAGUE,
      cc: [],
      original: {
        from: mailbox.me,
        subject: cold.subject,
        messageId: cold.rfcMessageId,
        text: "Worth a short call?",
        at: later(),
      },
      note: "Arjun, is this for us?",
      at: later(),
    });
    const reply = forwardReply({
      from: COLLEAGUE,
      to: mailbox.me,
      cc: [cold.to],
      subject: cold.subject,
      forwardMessageId: forwarded.messageId,
      originalMessageId: cold.rfcMessageId,
      text: "I handle billing here. Happy to talk on Thursday.",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [thread] = await threadRows(workspaceId);
    const [stored] = await syncedRows(workspaceId);
    expect(stored).toMatchObject({ threadId: thread?.id, fromAddress: COLLEAGUE.address });
    expect(thread?.originMessageId).toBe(cold.messageId);
  });

  it("AC-F025-2 a forward with the mailbox in Cc joins the thread it forwards", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const forwarded = forward({
      from: cold.to,
      to: COLLEAGUE,
      cc: [mailbox.me],
      original: {
        from: mailbox.me,
        subject: cold.subject,
        messageId: cold.rfcMessageId,
        text: "Worth a short call?",
        at: later(),
      },
      note: "Arjun, could you take this one?",
      at: later(),
    });
    await servers.deliver(mailbox.address, forwarded.raw);
    await mailbox.read();
    const [stored] = await syncedRows(workspaceId);
    const [thread] = await threadRows(workspaceId);
    expect(stored).toMatchObject({ threadId: thread?.id, subject: `Fwd: ${cold.subject}` });
  });

  it("AC-F025-2 without threading headers, the sender plus the subject (any reply prefix) places the reply", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const reply = headerlessReply({
      from: cold.to,
      to: mailbox.me,
      subject: cold.subject,
      text: "Gerne, nächste Woche passt.",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [thread] = await threadRows(workspaceId);
    const [stored] = await syncedRows(workspaceId);
    expect(stored).toMatchObject({ threadId: thread?.id, inReplyTo: null, references: [] });
    expect(stored?.subject).toBe(`AW: ${cold.subject}`);
    const [, matched] = await eventsOfType(workspaceId, ["thread.matched"]);
    expect(matched?.payload).toMatchObject({ rule: "sender_subject" });
  });

  it("AC-F025-2 the same subject from someone outside the thread is not placed by it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const stranger = headerlessReply({
      from: { name: "Someone Else", address: "someone@elsewhere.example" },
      to: mailbox.me,
      subject: cold.subject,
      prefix: "Re:",
      text: "Wrong thread.",
      at: later(),
    });
    await servers.deliver(mailbox.address, stranger.raw);
    await mailbox.read();
    expect(await syncedRows(workspaceId)).toHaveLength(0);
  });

  it("AC-F025-2 In-Reply-To wins over the subject: a reply naming an older thread joins that one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const first = await sendCold(mailbox);
    const second = await sendCold(mailbox, {
      to: [{ address: first.to.address, name: first.to.name }],
      idempotencyKey: `enr_test:${crypto.randomUUID()}:2`,
    });
    await runHandlers(workspaceId, ["message.sent"]);
    const threads = await threadRows(workspaceId);
    expect(threads).toHaveLength(2);
    const reply = gmailReply({
      from: first.to,
      to: mailbox.me,
      subject: second.subject,
      inReplyTo: first.rfcMessageId,
      text: "Replying to your first note.",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [stored] = await syncedRows(workspaceId);
    expect(stored?.threadId).toBe(
      threads.find((each) => each.originMessageId === first.messageId)?.id,
    );
  });

  it("AC-F025-2 Gmail: a message in Gmail's thread joins by its thread id when nothing else places it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedGmail(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const [thread] = await threadRows(workspaceId);
    expect(thread?.providerThreadId).not.toBeNull();
    // A colleague's note that Gmail filed in the thread, with neither
    // threading headers nor the subject: only Gmail's thread id places it.
    const note = newMessage({
      from: COLLEAGUE,
      to: mailbox.me,
      subject: "Following up for Priya",
      text: "Priya asked me to pick this up.",
      at: later(),
    });
    const outcome = await ingest(ingestContext(mailbox), {
      providerMessageId: `gmail-${crypto.randomUUID()}`,
      providerThreadId: thread?.providerThreadId ?? null,
      folder: "inbox",
      receivedAt: new Date(later()).toISOString(),
      raw: new TextEncoder().encode(note.raw),
    });
    expect(outcome).toBe("stored");
    const [stored] = await syncedRows(workspaceId);
    expect(stored).toMatchObject({ threadId: thread?.id, fromAddress: COLLEAGUE.address });
    const [, matched] = await eventsOfType(workspaceId, ["thread.matched"]);
    expect(matched?.payload).toMatchObject({ rule: "provider_thread" });
    expect(stored?.subject).not.toBe(cold.subject);
  });
});
