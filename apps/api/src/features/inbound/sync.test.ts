// T-031 step 1: the reads. Each mailbox is read through its coordinator
// at connect (the position is kept, no history), on a push, at the poll
// times of its provider's plan and at the catch-up, from its stored cursor.
// An expired cursor re-reads the outreach threads. Local D1 and R2, a fake
// clock, the fake Gmail and the fake SMTP and IMAP servers.
import {
  CATCHUP_SYNC_MINUTES,
  GMAIL_POLL_SECONDS,
  GMAIL_WATCH_RENEW_HOURS,
  IMAP_POLL_SECONDS,
  SYNC_READ_BATCH_MESSAGES,
  SYNC_READS_PER_RUN,
} from "@ce/core/constants";
import { createEvent, getEvent } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { eq, mailboxSyncs } from "@ce/db";
import { gmailReply, newMessage } from "@ce/testing/fixtures/mime";
import { runDurableObjectAlarm } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { refreshed, refresher } from "../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import { smtpMailbox } from "../send/fixtures/send.ts";
import {
  clock,
  connectedGmail,
  connectedSmtp,
  consumer,
  db,
  eventsOfType,
  gmail,
  later,
  logs,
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

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const TOPIC = "projects/coldmailer-demo/topics/gmail-push";

function replyTo(mailbox: ReadableMailbox, cold: SentCold, text = "Tell me more.") {
  return gmailReply({
    from: cold.to,
    to: mailbox.me,
    subject: cold.subject,
    inReplyTo: cold.rfcMessageId,
    text,
    at: later(),
  });
}

async function syncState(workspaceId: Id<"ws">, mailboxId: Id<"mbx">) {
  const [row] = await db()
    .forWorkspace(workspaceId)
    .select(mailboxSyncs, { where: eq(mailboxSyncs.mailboxId, mailboxId) });
  return row;
}

function watchCalls(): number {
  return gmail.requests.filter((request) => request.url.endsWith("/watch")).length;
}

describe("when mailboxes are read", () => {
  it("AC-F020-2 an IMAP mailbox is read every IMAP_POLL_SECONDS from its stored cursor", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const readAt = clock.now();
    expect(await mailbox.stub.pacing()).toMatchObject({
      catchUpAt: readAt + IMAP_POLL_SECONDS * MS_PER_SECOND,
    });
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, replyTo(mailbox, cold).raw);
    clock.set(readAt + IMAP_POLL_SECONDS * MS_PER_SECOND);
    expect(await runDurableObjectAlarm(mailbox.stub)).toBe(true);
    expect(await syncedRows(workspaceId)).toHaveLength(1);
    expect(await mailbox.stub.pacing()).toMatchObject({
      catchUpAt: clock.now() + IMAP_POLL_SECONDS * MS_PER_SECOND,
    });
  });

  it("AC-F019-2 a Gmail mailbox without push is polled every GMAIL_POLL_SECONDS", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const watches = watchCalls();
    const mailbox = await connectedGmail(workspaceId);
    expect(await mailbox.stub.pacing()).toMatchObject({
      catchUpAt: clock.now() + GMAIL_POLL_SECONDS * MS_PER_SECOND,
    });
    expect(watchCalls()).toBe(watches);
    expect((await syncState(workspaceId, mailbox.mailboxId))?.watchRenewAt).toBeNull();
  });

  it("AC-F019-2 with push the watch starts at the first read and is renewed every GMAIL_WATCH_RENEW_HOURS; reads fall back to the catch-up", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const watches = watchCalls();
    const mailbox = await connectedGmail(workspaceId, { push: TOPIC });
    const startedAt = clock.now();
    expect(watchCalls()).toBe(watches + 1);
    expect(await syncState(workspaceId, mailbox.mailboxId)).toMatchObject({
      watchRenewAt: startedAt + GMAIL_WATCH_RENEW_HOURS * MS_PER_HOUR,
    });
    expect(await mailbox.stub.pacing()).toMatchObject({
      catchUpAt: startedAt + CATCHUP_SYNC_MINUTES * MS_PER_MINUTE,
    });
    await mailbox.read();
    expect(watchCalls()).toBe(watches + 1);
    clock.set(startedAt + GMAIL_WATCH_RENEW_HOURS * MS_PER_HOUR);
    refresher.answers.push(refreshed(gmail.grant(mailbox.address).accessToken));
    await mailbox.read();
    expect(watchCalls()).toBe(watches + 2);
  });

  it("T-031 CL-EVENT-04 a push (mail.notification_received) reads the mailbox at once, under the push's correlation and causation ids", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedGmail(workspaceId, { push: TOPIC });
    const cold = await sendCold(mailbox);
    const reply = replyTo(mailbox, cold);
    await gmail.deliver(mailbox.address, reply.raw);
    const push = createEvent(getEvent("mail.notification_received", 1), {
      workspaceId,
      correlationId: newId("cor"),
      subject: `mailbox:${mailbox.mailboxId}`,
      payload: { mailboxId: mailbox.mailboxId, provider: "google", source: "push" },
    });
    expect(await deliver(consumer(), push)).toMatchObject({ acked: true });
    const [stored] = await syncedRows(workspaceId);
    expect(stored?.rfcMessageId).toBe(reply.messageId);
    const [event] = await eventsOfType(workspaceId, ["message.stored"]);
    expect(event).toMatchObject({ correlationId: push.correlationId, causationId: push.id });
  });

  it("T-031 mailbox.connected starts the sync at the connect position: mail from before is never read", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const plain = await smtpMailbox(workspaceId);
    const mailbox = { ...plain, me: { name: "Sam", address: plain.address } } as ReadableMailbox;
    const cold = await sendCold(plain);
    await servers.deliver(plain.address, replyTo(mailbox, cold, "Before the connect.").raw);
    const connected = createEvent(getEvent("mailbox.connected", 1), {
      workspaceId,
      correlationId: newId("cor"),
      subject: `mailbox:${plain.mailboxId}`,
      payload: {
        mailboxId: plain.mailboxId,
        provider: "smtp",
        providerAppId: null,
        visibility: "shared",
      },
    });
    expect(await deliver(consumer(), connected)).toMatchObject({ acked: true });
    expect(await syncState(workspaceId, plain.mailboxId)).toBeDefined();
    expect(await syncedRows(workspaceId)).toEqual([]);

    const after = replyTo(mailbox, cold, "After the connect.");
    await servers.deliver(plain.address, after.raw);
    expect(await deliver(consumer(), connected)).toMatchObject({ acked: true });
    // The same event again is skipped (CL-EVENT-03); the next read finds the new reply.
    expect(await syncedRows(workspaceId)).toEqual([]);
    clock.advance(IMAP_POLL_SECONDS * MS_PER_SECOND);
    const { coordinatorFor } = await import("../../objects/mailbox-coordinator/client.ts");
    const { env } = await import("cloudflare:workers");
    expect(
      await runDurableObjectAlarm(coordinatorFor(env.MAILBOX_COORDINATOR, plain.mailboxId)),
    ).toBe(true);
    expect((await syncedRows(workspaceId)).map((row) => row.rfcMessageId)).toEqual([
      after.messageId,
    ]);
  });

  it("T-031 an archived workspace's mailbox is not read (usableMailbox first)", async () => {
    const workspace = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspace.workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, replyTo(mailbox, cold).raw);
    expect(await workspace.archive()).toBe("archived");
    const connections = servers.connections.length;
    await mailbox.read();
    expect(servers.connections.length).toBe(connections);
    expect(await syncedRows(workspace.workspaceId)).toEqual([]);
  });

  it("AC-F020-2 a changed UIDVALIDITY re-reads the outreach threads, storing only what is new", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, replyTo(mailbox, cold, "First reply.").raw);
    await mailbox.read();
    servers.changeUidValidity(mailbox.address);
    const second = replyTo(mailbox, cold, "Second reply.");
    await servers.deliver(mailbox.address, second.raw);
    await mailbox.read();
    const rows = await syncedRows(workspaceId);
    expect(rows).toHaveLength(2);
    expect(rows[1]?.rfcMessageId).toBe(second.messageId);
    expect((await syncState(workspaceId, mailbox.mailboxId))?.lastResyncAt).toBe(clock.now());
  });

  it("AC-F019-3 an expired Gmail history re-reads the outreach threads", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedGmail(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    gmail.expireHistory(mailbox.address);
    const reply = replyTo(mailbox, cold);
    await gmail.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    expect((await syncedRows(workspaceId)).map((row) => row.rfcMessageId)).toEqual([
      reply.messageId,
    ]);
  });

  it("T-031 a Gmail token the provider refuses is refreshed by the coordinator and the read tried again", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedGmail(workspaceId);
    const cold = await sendCold(mailbox);
    await gmail.deliver(mailbox.address, replyTo(mailbox, cold).raw);
    gmail.expireAccessTokens(mailbox.address);
    refresher.answers.push(refreshed(gmail.grant(mailbox.address).accessToken));
    await mailbox.read();
    expect(refresher.requests).toHaveLength(1);
    expect(await syncedRows(workspaceId)).toHaveLength(1);
  });

  it("T-031 a run reads at most SYNC_READS_PER_RUN batches; the rest is read at once by the next run", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const total = SYNC_READS_PER_RUN * SYNC_READ_BATCH_MESSAGES + 1;
    for (let index = 0; index < total; index += 1)
      await servers.deliver(
        mailbox.address,
        newMessage({
          from: { name: "Shop", address: `offers${String(index)}@shop.example` },
          to: mailbox.me,
          subject: `Offer ${String(index)}`,
          text: "Ten percent off.",
          at: clock.now(),
        }).raw,
      );
    await mailbox.read();
    const readAt = clock.now();
    expect(await mailbox.stub.pacing()).toMatchObject({ catchUpAt: readAt });
    expect(await runDurableObjectAlarm(mailbox.stub)).toBe(true);
    const skipped = await eventsOfType(workspaceId, ["message.skipped"]);
    expect(skipped.map((event) => event.payload)).toEqual([
      { mailboxId: mailbox.mailboxId, count: total - 1 },
      { mailboxId: mailbox.mailboxId, count: 1 },
    ]);
    expect(await mailbox.stub.pacing()).toMatchObject({
      catchUpAt: readAt + IMAP_POLL_SECONDS * MS_PER_SECOND,
    });
  });

  it("CL-SEC-02 the read's log lines carry counts and codes, never an address, subject or body", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const text = "A very particular sentence about invoices.";
    await servers.deliver(mailbox.address, replyTo(mailbox, cold, text).raw);
    logs.length = 0;
    await mailbox.read();
    const written = logs.join("\n");
    expect(written).toContain("mailbox read");
    for (const secret of [cold.to.address, mailbox.address, cold.subject, text])
      expect(written).not.toContain(secret);
  });
});
