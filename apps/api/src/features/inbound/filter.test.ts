// T-031: the outreach filter (AC-F025-1, CL-SEC-05). Mail that is not in a
// thread the workspace started and not from a known contact or company
// domain is skipped before anything is stored; only a count is kept.
import { newId, type Id } from "@ce/core/ids";
import { autoReply, gmailReply, newMessage, newsletter } from "@ce/testing/fixtures/mime";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { outreachDirectory } from "./directory.ts";
import {
  connectedSmtp,
  eventsOfType,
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

async function rawObjects(workspaceId: Id<"ws">): Promise<string[]> {
  const listed = await env.BLOBS.list({ prefix: `raw/${workspaceId}/` });
  return listed.objects.map((object) => object.key);
}

describe("outreach filter", () => {
  it("AC-F025-1 CL-SEC-05 personal mail is skipped before storage: no row, no raw copy, only a count", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const friend = { name: "Jo Bloggs", address: "jo@friends.example" };
    await servers.deliver(
      mailbox.address,
      newsletter({
        from: { name: "Finance Weekly", address: "news@financeweekly.example" },
        to: mailbox.me,
        subject: "This week in finance",
        at: later(),
      }).raw,
    );
    await servers.deliver(
      mailbox.address,
      newMessage({
        from: friend,
        to: mailbox.me,
        subject: "Dinner on Friday?",
        text: "8pm?",
        at: later(),
      }).raw,
    );
    await mailbox.read();

    expect(await syncedRows(workspaceId)).toEqual([]);
    expect(await threadRows(workspaceId)).toEqual([]);
    expect(await rawObjects(workspaceId)).toEqual([]);
    const skipped = await eventsOfType(workspaceId, ["message.skipped"]);
    expect(skipped.map((event) => [event.subject, event.payload])).toEqual([
      [`mailbox:${mailbox.mailboxId}`, { mailboxId: mailbox.mailboxId, count: 2 }],
    ]);
    expect(JSON.stringify(skipped)).not.toContain(friend.address);
  });

  it("AC-F025-1 a reply in a thread the workspace started is stored raw in R2 with its row", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const reply = gmailReply({
      from: cold.to,
      to: mailbox.me,
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Tell me more.",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [stored] = await syncedRows(workspaceId);
    expect(stored?.rawKey).toBe(`raw/${workspaceId}/${stored?.id ?? ""}.eml`);
    const object = await env.BLOBS.get(stored?.rawKey ?? "");
    expect(await object?.text()).toBe(reply.raw);
    const events = await eventsOfType(workspaceId, ["message.received", "message.stored"]);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      [
        "message.received",
        {
          messageId: stored?.id,
          mailboxId: mailbox.mailboxId,
          threadId: stored?.threadId,
          direction: "inbound",
        },
      ],
      [
        "message.stored",
        {
          messageId: stored?.id,
          mailboxId: mailbox.mailboxId,
          threadId: stored?.threadId,
          direction: "inbound",
          bounce: false,
        },
      ],
    ]);
  });

  it("AC-F025-1 a new email from a known contact opens a new thread on their record", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const fresh = newMessage({
      from: cold.to,
      to: mailbox.me,
      subject: "Another question",
      text: "Separate topic: do you support Xero?",
      at: later(),
    });
    await servers.deliver(mailbox.address, fresh.raw);
    await mailbox.read();
    const threads = await threadRows(workspaceId);
    expect(threads).toHaveLength(2);
    const [stored] = await syncedRows(workspaceId);
    expect(threads.find((thread) => thread.id === stored?.threadId)).toMatchObject({
      startedBy: "them",
      subject: "Another question",
      originMessageId: stored?.id,
    });
    const matched = await eventsOfType(workspaceId, ["thread.matched"]);
    expect(matched.at(-1)?.payload).toMatchObject({ rule: "new_thread", messageId: stored?.id });
  });

  it("AC-F025-1 mail from a known company's domain is stored, linked to the contact and company the directory names", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const contactId = newId("ct");
    const companyId = newId("co");
    const remove = outreachDirectory.define({
      name: "test_companies",
      find: (workspace, address) =>
        Promise.resolve(
          workspace.workspaceId === workspaceId && address.endsWith("@copperleaf.example")
            ? { contactId, companyId }
            : null,
        ),
    });
    try {
      await servers.deliver(
        mailbox.address,
        newMessage({
          from: { name: "Dana Okafor", address: "dana@copperleaf.example" },
          to: mailbox.me,
          subject: "Saw your note to Priya",
          text: "I run finance here; can we talk?",
          at: later(),
        }).raw,
      );
      await mailbox.read();
    } finally {
      remove();
    }
    const [thread] = await threadRows(workspaceId);
    expect(thread).toMatchObject({ contactId, companyId, startedBy: "them" });
    const [matched] = await eventsOfType(workspaceId, ["thread.matched"]);
    expect(matched?.payload).toMatchObject({ contactId, companyId, rule: "new_thread" });
  });

  it("AC-F025-1 what the person writes from their own mail app is kept only inside an outreach thread", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const own = gmailReply({
      from: mailbox.me,
      to: cold.to,
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Adding one more thing I forgot.",
      at: later(),
    });
    const personal = newMessage({
      from: mailbox.me,
      to: { name: "Mum", address: "mum@family.example" },
      subject: "Sunday",
      text: "See you then.",
      at: later(),
    });
    await servers.deliver(mailbox.address, own.raw, "Sent");
    await servers.deliver(mailbox.address, personal.raw, "Sent");
    await mailbox.read();
    const rows = await syncedRows(workspaceId);
    expect(rows.map((row) => [row.rfcMessageId, row.direction, row.status, row.purpose])).toEqual([
      [own.messageId, "outbound", "sent", "reply"],
    ]);
    const [thread] = await threadRows(workspaceId);
    expect(rows[0]?.threadId).toBe(thread?.id);
    const stored = await eventsOfType(workspaceId, ["message.received", "message.stored"]);
    expect(stored.map((event) => event.type)).toEqual(["message.stored"]);
  });

  it("AC-F025-1 an auto-reply in the thread is stored for triage, which reads its headers", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(
      mailbox.address,
      autoReply({
        from: cold.to,
        to: mailbox.me,
        subject: cold.subject,
        inReplyTo: cold.rfcMessageId,
        text: "I am out of the office until Monday.",
        at: later(),
      }).raw,
    );
    await mailbox.read();
    const [stored] = await syncedRows(workspaceId);
    expect(stored?.subject).toBe(`Automatic reply: ${cold.subject}`);
  });
});
