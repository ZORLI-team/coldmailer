// T-031: the same message delivered twice is stored once (AC-F025-4):
// delivered twice, read twice, read by two readers at once, without a
// Message-ID, and the Sent copies of what the workspace sent itself.
import { gmailReply, newMessage } from "@ce/testing/fixtures/mime";
import { eq, mailboxSyncs } from "@ce/db";
import { describe, expect, it } from "vitest";
import { ingest } from "./ingest.ts";
import {
  connectedGmail,
  connectedSmtp,
  db,
  eventsOfType,
  gmail,
  ingestContext,
  later,
  messageRows,
  provisionedWorkspace,
  runHandlers,
  sendCold,
  servers,
  syncedRows,
  useInbound,
  type ReadableMailbox,
  type SentCold,
} from "./fixtures/inbound.ts";

useInbound();

function replyTo(mailbox: ReadableMailbox, cold: SentCold) {
  return gmailReply({
    from: cold.to,
    to: mailbox.me,
    subject: cold.subject,
    inReplyTo: cold.rfcMessageId,
    text: "Sounds good.",
    at: later(),
  });
}

describe("one copy per message", () => {
  it("AC-F025-4 the same reply delivered twice to the inbox is stored once", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const reply = replyTo(mailbox, cold);
    await servers.deliver(mailbox.address, reply.raw);
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    expect((await syncedRows(workspaceId)).map((row) => row.rfcMessageId)).toEqual([
      reply.messageId,
    ]);
    expect(await eventsOfType(workspaceId, ["message.stored"])).toHaveLength(1);
    expect(await eventsOfType(workspaceId, ["message.skipped"])).toEqual([]);
  });

  it("AC-F025-4 reading the same changes again (a run cut short before its cursor was kept) stores nothing new", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const [before] = await db()
      .forWorkspace(workspaceId)
      .select(mailboxSyncs, { where: eq(mailboxSyncs.mailboxId, mailbox.mailboxId) });
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, replyTo(mailbox, cold).raw);
    await mailbox.read();
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(
          mailboxSyncs,
          { cursor: before?.cursor ?? "" },
          eq(mailboxSyncs.mailboxId, mailbox.mailboxId),
        ),
    ]);
    await mailbox.read();
    expect(await syncedRows(workspaceId)).toHaveLength(1);
    expect(await eventsOfType(workspaceId, ["message.stored"])).toHaveLength(1);
  });

  it("AC-F025-4 two readers storing the same message at the same moment store it once", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const reply = replyTo(mailbox, cold);
    const fetched = {
      providerMessageId: "inbox:1:7",
      providerThreadId: null,
      folder: "inbox" as const,
      receivedAt: new Date(later()).toISOString(),
      raw: new TextEncoder().encode(reply.raw),
    };
    const outcomes = await Promise.all([
      ingest(ingestContext(mailbox), fetched),
      ingest(ingestContext(mailbox), fetched),
    ]);
    expect(outcomes.sort()).toEqual(["duplicate", "stored"]);
    expect(await syncedRows(workspaceId)).toHaveLength(1);
  });

  it("AC-F025-4 a message without a Message-ID gets one from its bytes: the same bytes twice are one message", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const note = newMessage({
      from: cold.to,
      to: mailbox.me,
      subject: "Quick one",
      text: "Sent from an old script without a Message-ID.",
      at: later(),
      withoutMessageId: true,
    });
    await servers.deliver(mailbox.address, note.raw);
    await servers.deliver(mailbox.address, note.raw);
    await mailbox.read();
    const rows = await syncedRows(workspaceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.rfcMessageId).toMatch(/^<[0-9a-f]{64}@no-message-id\.invalid>$/);
  });

  it("AC-F025-4 the Sent copies of what the workspace sent are not stored again (IMAP and Gmail)", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const imap = await connectedSmtp(workspaceId);
    const google = await connectedGmail(workspaceId);
    const fromImap = await sendCold(imap);
    const fromGmail = await sendCold(google);
    expect(servers.folder(imap.address, "Sent").messages).toHaveLength(1);
    expect(gmail.labelled(google.address, "SENT")).toHaveLength(1);
    await imap.read();
    await google.read();
    const rows = await messageRows(workspaceId);
    expect(rows.map((row) => [row.id, row.direction])).toEqual([
      [fromImap.messageId, "outbound"],
      [fromGmail.messageId, "outbound"],
    ]);
    expect(await eventsOfType(workspaceId, ["message.skipped", "message.stored"])).toEqual([]);
  });
});
