// T-026: what the SMTP and IMAP adapter does beyond the shared contract:
// reading above the last UID in the inbox and Sent, the UIDVALIDITY resync
// (AC-F020-2), the copy in Sent (AC-F020-3) and its installation.
import { IMAP_LITERAL_MAX_BYTES, IMAP_POLL_SECONDS } from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { inboundMessage, messageIdsOf, outgoingMail } from "../contract/test/messages.ts";
import { adapterRegistry } from "../../registry.ts";
import { decodeCursor, encodeCursor } from "./cursor.ts";
import { smtpImapWorld, SAM } from "./fixtures/smtp-imap-world.ts";
import { imapSyncPlan } from "./sync-plan.ts";

const READ = { limit: 50 };

async function changes(world: ReturnType<typeof smtpImapWorld>, cursor: string, limit = 50) {
  const batch = await world.adapter.readChanges(cursor, { limit });
  if (batch.kind !== "changes") throw new Error("expired");
  return batch;
}

describe("the SMTP and IMAP adapter", () => {
  it("AC-F020-2 polls every IMAP_POLL_SECONDS above the last seen UID", () => {
    expect(imapSyncPlan()).toEqual({ mode: "poll", readEverySeconds: IMAP_POLL_SECONDS });
  });

  it("AC-F020-2 reads only what came above the stored UID, and nothing when nothing did", async () => {
    const world = smtpImapWorld();
    await world.deliver(inboundMessage({ to: SAM, subject: "Old" }).raw);
    const cursor = await world.adapter.currentPosition();
    const inbox = world.servers.folder(SAM, "INBOX");
    expect(decodeCursor(cursor)?.inbox).toEqual({ uidValidity: inbox.uidValidity, lastUid: 1 });
    // RFC 3501's `2:*` still matches UID 1 when it is the highest: nothing new must be read.
    expect((await changes(world, cursor)).messages).toEqual([]);
    const fresh = inboundMessage({ to: SAM, subject: "New" });
    await world.deliver(fresh.raw);
    const batch = await changes(world, cursor);
    expect(await messageIdsOf(batch.messages)).toEqual([fresh.messageId]);
    expect(batch.messages[0]).toMatchObject({
      providerMessageId: `inbox:${String(inbox.uidValidity)}:2`,
      providerThreadId: null,
      folder: "inbox",
      receivedAt: new Date(world.clock.now()).toISOString(),
    });
    expect(decodeCursor(batch.cursor)?.inbox.lastUid).toBe(2);
  });

  it("AC-F020-2 reading leaves the person's mail unread", async () => {
    const world = smtpImapWorld();
    const cursor = await world.adapter.currentPosition();
    await world.deliver(inboundMessage({ to: SAM, subject: "Still unread" }).raw);
    await changes(world, cursor);
    expect(world.servers.folder(SAM, "INBOX").messages[0]?.flags).toEqual([]);
  });

  it("AC-F020-2 reads replies the person sent from their own mail app, as sent, oldest first", async () => {
    const world = smtpImapWorld();
    const cursor = await world.adapter.currentPosition();
    const theirs = inboundMessage({ to: SAM, subject: "Re: Hello" });
    await world.deliver(theirs.raw);
    world.clock.advance(MS_PER_MINUTE);
    const mine = inboundMessage({ to: "dana@prospect.example", from: SAM, subject: "Re: Hello" });
    await world.servers.deliver(SAM, mine.raw, "Sent");
    world.clock.advance(MS_PER_MINUTE);
    const later = inboundMessage({ to: SAM, subject: "Re: Hello again" });
    await world.deliver(later.raw);
    const first = await changes(world, cursor, 2);
    expect(await messageIdsOf(first.messages)).toEqual([theirs.messageId, mine.messageId]);
    expect(first.messages.map((m) => m.folder)).toEqual(["inbox", "sent"]);
    expect(first.more).toBe(true);
    const rest = await changes(world, first.cursor, 2);
    expect(await messageIdsOf(rest.messages)).toEqual([later.messageId]);
    expect(rest.more).toBe(false);
  });

  it("AC-F020-2 a UIDVALIDITY change expires the cursor; the resync re-reads the outreach threads only", async () => {
    const world = smtpImapWorld();
    const cursor = await world.adapter.currentPosition();
    const ours = await world.adapter.send(outgoingMail(SAM));
    world.clock.advance(MS_PER_MINUTE);
    const reply = inboundMessage({
      to: SAM,
      subject: "Re: A question about your onboarding",
      inReplyTo: ours.messageId,
      references: [ours.messageId],
    });
    await world.deliver(reply.raw);
    await world.deliver(inboundMessage({ to: SAM, subject: "Personal" }).raw);
    world.servers.changeUidValidity(SAM, "INBOX");
    expect(await world.adapter.readChanges(cursor, READ)).toEqual({ kind: "expired" });
    const result = await world.adapter.resync([
      { providerThreadId: null, messageIds: [ours.messageId] },
    ]);
    expect(await messageIdsOf(result.messages)).toEqual([ours.messageId, reply.messageId]);
    expect(result.messages.map((m) => m.folder)).toEqual(["sent", "inbox"]);
    const fresh = decodeCursor(result.cursor);
    expect(fresh?.inbox.uidValidity).toBe(world.servers.folder(SAM, "INBOX").uidValidity);
    expect((await changes(world, result.cursor)).messages).toEqual([]);
  });

  it("CR-221 a message too large to read is passed over, and what came with it is read", async () => {
    const world = smtpImapWorld();
    const cursor = await world.adapter.currentPosition();
    const huge = inboundMessage({ to: SAM, subject: "Huge" });
    await world.deliver(`${huge.raw}${"x".repeat(IMAP_LITERAL_MAX_BYTES)}`);
    world.clock.advance(MS_PER_MINUTE);
    const reply = inboundMessage({ to: SAM, subject: "Re: Hello" });
    await world.deliver(reply.raw);
    const batch = await changes(world, cursor);
    expect(await messageIdsOf(batch.messages)).toEqual([reply.messageId]);
    expect(decodeCursor(batch.cursor)?.inbox.lastUid).toBe(2);
    world.servers.changeUidValidity(SAM, "INBOX");
    const again = await world.adapter.resync([
      { providerThreadId: null, messageIds: [huge.messageId, reply.messageId] },
    ]);
    expect(await messageIdsOf(again.messages)).toEqual([reply.messageId]);
    // 50 MiB pass through the fake server, which takes seconds on a busy machine.
  }, 30_000);

  it("AC-F020-2 a Sent folder renumbered alone also expires the cursor; a foreign cursor is expired", async () => {
    const world = smtpImapWorld();
    const cursor = await world.adapter.currentPosition();
    world.servers.changeUidValidity(SAM, "Sent");
    expect(await world.adapter.readChanges(cursor, READ)).toEqual({ kind: "expired" });
    expect(await world.adapter.readChanges("12345", READ)).toEqual({ kind: "expired" });
    expect(
      decodeCursor(encodeCursor({ inbox: { uidValidity: 7, lastUid: 3 }, sent: null })),
    ).toEqual({ inbox: { uidValidity: 7, lastUid: 3 }, sent: null });
  });

  it("AC-F020-3 appends every sent message to Sent, marked read, with the bytes that were sent", async () => {
    const world = smtpImapWorld();
    const mail = outgoingMail(SAM);
    const receipt = await world.adapter.send(mail);
    const sent = world.servers.folder(SAM, "Sent");
    expect(sent.messages).toHaveLength(1);
    expect(sent.messages[0]?.flags).toEqual(["\\Seen"]);
    expect(sent.messages[0]?.raw).toBe(world.servers.submissions(SAM)[0]?.raw);
    expect(receipt).toEqual({
      messageId: mail.messageId,
      providerMessageId: `sent:${String(sent.uidValidity)}:1`,
      providerThreadId: null,
      sentAt: new Date(world.clock.now()).toISOString(),
    });
    expect(world.servers.submissions(SAM)[0]?.recipients).toEqual(["dana@prospect.example"]);
  });

  it("AC-F020-3 a copy that could not be saved does not fail the send, and is saved again later", async () => {
    const world = smtpImapWorld();
    const mail = outgoingMail(SAM, { cc: [{ address: "lee@prospect.example", name: null }] });
    world.servers.failNext("imap", "unavailable");
    const receipt = await world.adapter.send(mail);
    expect(receipt.providerMessageId).toBeNull();
    expect(world.servers.submissions(SAM)[0]?.recipients).toEqual([
      "dana@prospect.example",
      "lee@prospect.example",
    ]);
    expect(world.servers.folder(SAM, "Sent").messages).toEqual([]);
    const copy = await world.adapter.saveSentCopy(mail, Date.parse(receipt.sentAt));
    const sent = world.servers.folder(SAM, "Sent");
    expect(copy).toBe(`sent:${String(sent.uidValidity)}:1`);
    expect(sent.messages[0]?.raw).toBe(world.servers.submissions(SAM)[0]?.raw);
  });

  it("T-026 is installed in the API's adapter registry as the SMTP mailbox adapter", async () => {
    expect(adapterRegistry.find("smtp-imap")).toMatchObject({
      kind: "mailbox",
      provider: "smtp",
      secrets: ["password"],
      allowedFor: ["cold", "replies", "notices"],
    });
    const world = smtpImapWorld();
    const built = adapterRegistry.create("mailbox", "smtp-imap", {
      mailbox: { id: "mbx_fake", address: SAM },
      config: {},
      credentials: {
        kind: "password",
        username: SAM,
        password: world.secrets[0] ?? "",
        smtp: world.smtp,
        imap: world.imap,
      },
      fetch: () => Promise.reject(new Error("not called")),
      connect: world.connect,
      now: () => world.clock.now(),
    });
    await expect(built.verify()).resolves.toBeUndefined();
    expect(built.provider).toBe("smtp");
  });
});
