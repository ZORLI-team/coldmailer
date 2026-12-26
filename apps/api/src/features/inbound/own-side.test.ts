// CR-221: a coworker's own mail stays out, a bounce that does not name our
// email still counts, a reply is dated when it arrived, and a mailbox whose
// password stopped working says so once.
import { MS_PER_DAY } from "@ce/core/time";
import { eq, mailboxes } from "@ce/db";
import { gmailReply, newMessage, postfixBounce } from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { isSuppressed } from "../suppression/index.ts";
import {
  clock,
  connectedSmtp,
  db,
  eventsOfType,
  later,
  provisionedWorkspace,
  runHandlers,
  sendCold,
  servers,
  syncedRows,
  useInbound,
  type ReadableMailbox,
} from "./fixtures/inbound.ts";

useInbound();

async function healthOf(mailbox: ReadableMailbox) {
  const [row] = await db()
    .forWorkspace(mailbox.workspaceId)
    .select(mailboxes, { where: eq(mailboxes.id, mailbox.mailboxId) });
  return row?.health ?? null;
}

describe("incoming mail", () => {
  it("CR-221 a coworker copied into a thread does not make their other mail outreach", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const coworker = { name: "Kim", address: `kim@${mailbox.domain}` };
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const reply = gmailReply({
      from: cold.to,
      to: mailbox.me,
      cc: [coworker],
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Kim, can you look at this?",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    await servers.deliver(
      mailbox.address,
      newMessage({
        from: coworker,
        to: mailbox.me,
        subject: "Salary review",
        text: "Private.",
        at: later(),
      }).raw,
    );
    const answer = gmailReply({
      from: coworker,
      to: mailbox.me,
      subject: cold.subject,
      inReplyTo: reply.messageId,
      text: "I can take this one.",
      at: later(),
    });
    await servers.deliver(mailbox.address, answer.raw);
    await mailbox.read();
    expect((await syncedRows(workspaceId)).map((row) => row.rfcMessageId)).toEqual([
      reply.messageId,
      answer.messageId,
    ]);
  });

  it("CR-221 a bounce that names another Message-ID is about the last email sent to that address", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const report = postfixBounce({
      mailbox: mailbox.me,
      original: {
        messageId: "<rewritten@relay.example>",
        to: cold.to,
        subject: cold.subject,
        at: later(),
      },
      at: later(),
    });
    await servers.deliver(mailbox.address, report.raw);
    await mailbox.read();
    const [detected] = await eventsOfType(workspaceId, ["bounce.detected"]);
    expect(detected?.payload).toMatchObject({ bouncedMessageId: cold.messageId, kind: "hard" });
    await runHandlers(workspaceId, ["bounce.detected"]);
    expect(await isSuppressed(db(), cold.to.address)).toBe(true);
  });

  it("CR-221 a reply from a clock that is a day behind is dated when it arrived", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const reply = gmailReply({
      from: cold.to,
      to: mailbox.me,
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Yes.",
      at: later() - MS_PER_DAY,
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [stored] = await syncedRows(workspaceId);
    expect(Math.abs((stored?.sentAt ?? 0) - clock.now())).toBeLessThan(MS_PER_DAY / 24);
  });

  it("CR-221 a refused password makes the mailbox Reconnect needed after two reads, once, until it works", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const refused = async () => {
      servers.failNext("imap", "auth");
      await mailbox.read().catch(() => null);
    };
    await refused();
    expect(await healthOf(mailbox)).toBeNull();
    await refused();
    await refused();
    expect(await healthOf(mailbox)).toBe("reconnect_needed");
    await mailbox.read();
    expect(await healthOf(mailbox)).toBe("healthy");
    const changes = await eventsOfType(workspaceId, ["mailbox.health_changed"]);
    expect(changes.map((event) => event.payload)).toEqual([
      expect.objectContaining({ health: "reconnect_needed", previousHealth: "healthy" }),
      expect.objectContaining({ health: "healthy", previousHealth: "reconnect_needed" }),
    ]);
  });
});
