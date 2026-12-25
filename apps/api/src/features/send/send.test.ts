// T-030: the one send function (F-024). Local D1, R2 and the mailbox's
// coordinator, with the fake SMTP and IMAP servers and the fake Gmail from
// @ce/testing in place of the network; no real mail host is reached.
import { AppError } from "@ce/core/errors";
import PostalMime from "postal-mime";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SEND_SPACING_MAX_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  clock,
  refreshed,
  refresher,
} from "../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import { readUnsubscribeToken, addressHashOf } from "../suppression/index.ts";
import {
  API_BASE,
  coldEmail,
  gmail,
  gmailMailbox,
  logs,
  masterKey,
  messageRow,
  messageRows,
  provisionedWorkspace,
  sendContext,
  sendEvents,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/send.ts";
import { send } from "./send.ts";

useSend();

function sent<Outcome extends { outcome: string }>(outcome: Outcome) {
  if (outcome.outcome !== "sent" && outcome.outcome !== "already_sent")
    throw new Error(`expected a sent message, got ${JSON.stringify(outcome)}`);
  return outcome as Extract<Outcome, { messageId: string; rfcMessageId: string }>;
}

describe("the idempotency key", () => {
  it("AC-F024-1 every send carries an idempotency key; sending it again answers the message already sent", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    const first = sent(await send(sendContext(), message));
    expect(first.outcome).toBe("sent");
    const again = await send(sendContext(), message);
    expect(again).toEqual({ ...first, outcome: "already_sent" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    expect((await sendEvents(workspaceId)).map((event) => event.type)).toEqual([
      "send.requested",
      "message.sent",
    ]);
    const refused = await send(sendContext(), { ...message, idempotencyKey: "" }).catch(
      (error: unknown) => error,
    );
    expect(refused).toBeInstanceOf(AppError);
    expect((refused as AppError).code).toBe("validation.invalid_input");
  });

  it("AC-F024-1 a retry after a provider failure sends the same message once, with the same Message-ID", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    servers.failNext("smtp", "unavailable");
    const failed = await send(sendContext(), message);
    expect(failed).toMatchObject({ outcome: "failed", code: "mail.unavailable", retryable: true });
    if (failed.outcome !== "failed") throw new Error("expected a failure");
    expect(await messageRow(workspaceId, failed.messageId)).toMatchObject({
      status: "failed",
      failureCode: "mail.unavailable",
      attempts: 1,
    });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);

    const retried = sent(await send(sendContext(), message));
    expect(retried.messageId).toBe(failed.messageId);
    const row = await messageRow(workspaceId, failed.messageId);
    expect(row).toMatchObject({ status: "sent", attempts: 2, failureCode: null });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    expect(servers.submissions(mailbox.address)[0]?.raw).toContain(
      `Message-ID: ${row?.rfcMessageId ?? ""}`,
    );
    const events = await sendEvents(workspaceId);
    expect(
      events.map((event) => [event.type, (event.payload as { attempt?: number }).attempt]),
    ).toEqual([
      ["send.requested", 1],
      ["send.failed", 1],
      ["send.requested", 2],
      ["message.sent", undefined],
    ]);
    expect(await send(sendContext(), message)).toMatchObject({ outcome: "already_sent" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });

  it("AC-F024-1 two sends of one key at the same moment reach the provider once", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    const outcomes = await Promise.all([
      send(sendContext(), message),
      send(sendContext(), message),
    ]);
    expect(outcomes.map((outcome) => outcome.outcome).sort()).toEqual(["in_progress", "sent"]);
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    expect(await messageRows(workspaceId)).toHaveLength(1);
  });
});

describe("storing the sent message", () => {
  it("AC-F024-4 the sent message is stored raw in R2 and as a row with its Message-ID, and left in Sent", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    const outcome = sent(await send(sendContext(), message));
    const row = await messageRow(workspaceId, outcome.messageId);
    expect(row).toMatchObject({
      direction: "outbound",
      purpose: "cold",
      status: "sent",
      mailboxId: mailbox.mailboxId,
      idempotencyKey: message.idempotencyKey,
      rfcMessageId: outcome.rfcMessageId,
      subject: "Northwind supplier payments",
      fromAddress: mailbox.address,
      addresses: { to: [message.to[0]?.address], cc: [] },
      rawKey: `raw/${workspaceId}/${outcome.messageId}.eml`,
      sentAt: outcome.sentAt,
    });
    expect(outcome.rfcMessageId).toMatch(new RegExp(`^<msg_[0-9a-z]+@${mailbox.domain}>$`));
    expect(row?.providerMessageId).toMatch(/^sent:/);
    const raw = await (await env.BLOBS.get(row?.rawKey ?? ""))?.text();
    expect(raw).toBe(servers.submissions(mailbox.address)[0]?.raw);
    expect(servers.folder(mailbox.address, "Sent").messages.map((entry) => entry.raw)).toEqual([
      raw,
    ]);
    const parsed = await PostalMime.parse(raw ?? "");
    expect(parsed.messageId).toBe(outcome.rfcMessageId);
    expect(parsed.text).toBe(
      "Hi Priya,\n\nSaw Northwind moved its supplier payments to weekly runs.\n\nWorth a short call next week?",
    );
  });

  it("AC-F024-4 a Sent copy that could not be saved is tried once more with saveSentCopy", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    servers.failNext("imap", "unavailable");
    const outcome = sent(await send(sendContext(), coldEmail(mailbox)));
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    expect(servers.folder(mailbox.address, "Sent").messages).toHaveLength(1);
    expect((await messageRow(workspaceId, outcome.messageId))?.providerMessageId).toMatch(/^sent:/);
  });

  it("AC-F024-4 Gmail: a reply goes in the thread of the first email and both are stored with Gmail's ids", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await gmailMailbox(workspaceId);
    const first = sent(await send(sendContext(), coldEmail(mailbox)));
    const firstRow = await messageRow(workspaceId, first.messageId);
    expect(firstRow?.providerThreadId).toEqual(expect.any(String));
    // Replies take the mailbox's next slot too, a random gap after the first email.
    clock.advance(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
    const reply = coldEmail(mailbox, {
      purpose: "reply",
      firstEmail: false,
      template: {
        kind: "inline",
        subject: "Re: Northwind supplier payments",
        body: "Tuesday works.",
      },
      thread: {
        threadId: null,
        inReplyTo: first.rfcMessageId,
        references: [first.rfcMessageId],
        providerThreadId: firstRow?.providerThreadId ?? null,
      },
    });
    const answer = sent(await send(sendContext(), reply));
    expect(answer.providerThreadId).toBe(firstRow?.providerThreadId);
    const stored = gmail.findByMessageId(mailbox.address, answer.rfcMessageId);
    expect(stored?.threadId).toBe(firstRow?.providerThreadId);
    expect(gmail.labelled(mailbox.address, "SENT")).toHaveLength(2);
    const replyRow = await messageRow(workspaceId, answer.messageId);
    expect(replyRow).toMatchObject({
      purpose: "reply",
      inReplyTo: first.rfcMessageId,
      references: [first.rfcMessageId],
    });
    const raw = await (await env.BLOBS.get(replyRow?.rawKey ?? ""))?.text();
    expect(raw).toContain(`In-Reply-To: ${first.rfcMessageId}`);
    expect(raw).not.toContain("List-Unsubscribe");
  });

  it("T-030 Gmail: a token the provider refuses is refreshed by the coordinator and the send tried once more", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await gmailMailbox(workspaceId);
    gmail.expireAccessTokens(mailbox.address);
    const fresh = gmail.grant(mailbox.address);
    refresher.answers.push(refreshed(fresh.accessToken));
    const outcome = sent(await send(sendContext(), coldEmail(mailbox)));
    expect(outcome.outcome).toBe("sent");
    expect(refresher.requests).toHaveLength(1);
    expect(gmail.submitted(mailbox.address)).toHaveLength(1);
  });

  it("CR-139 a server error after the hand over may have sent it: left sending, never sent again", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await gmailMailbox(workspaceId);
    const message = coldEmail(mailbox);
    gmail.failNext(500);
    const unknown = await send(sendContext(), message);
    expect(unknown).toMatchObject({ outcome: "in_progress" });
    if (unknown.outcome !== "in_progress" || unknown.messageId === null)
      throw new Error("expected the message left sending");
    expect(await messageRow(workspaceId, unknown.messageId)).toMatchObject({
      status: "sending",
      attempts: 1,
    });
    expect(await send(sendContext(), message)).toMatchObject({ outcome: "in_progress" });
    expect(gmail.submitted(mailbox.address)).toHaveLength(0);
    expect((await sendEvents(workspaceId)).map((event) => event.type)).toEqual(["send.requested"]);
  });
});

describe("the unsubscribe headers", () => {
  it("AC-F023-1 every cold email carries List-Unsubscribe (https and mailto) and One-Click, signed for its recipient", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    const outcome = sent(await send(sendContext(), message));
    const parsed = await PostalMime.parse(servers.submissions(mailbox.address)[0]?.raw ?? "");
    const header = (name: string) =>
      parsed.headers.find((entry) => entry.key === name)?.value ?? "";
    expect(header("list-unsubscribe-post")).toBe("List-Unsubscribe=One-Click");
    const match = /^<(https:[^>]+)>, <mailto:([^>]+)>$/.exec(header("list-unsubscribe"));
    expect(match?.[2]).toMatch(/\?subject=unsubscribe%20msg_[0-9A-Z]{26}$/);
    expect(match?.[2]?.startsWith(`${mailbox.address}?`)).toBe(true);
    const url = new URL(match?.[1] ?? "");
    expect(url.origin).toBe(API_BASE);
    const token = await readUnsubscribeToken(masterKey, url.pathname.replace(/^\/u\//, ""));
    expect(token).toMatchObject({
      workspaceId,
      addressHash: await addressHashOf(message.to[0]?.address ?? ""),
      messageId: outcome.messageId,
    });
  });
});

describe("events and logs", () => {
  it("CL-EVENT-04 the request's correlation and causation ids are on every event", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox, { causationId: "evt_01JC7Z0000000000000000000A" });
    await send(sendContext(), message);
    const events = await sendEvents(workspaceId);
    expect(events).toHaveLength(2);
    for (const event of events)
      expect(event).toMatchObject({
        correlationId: message.correlationId,
        causationId: message.causationId,
        actor: "system",
      });
  });

  it("CL-SEC-02 no address, subject or body reaches a log line or an event", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const message = coldEmail(mailbox);
    logs.length = 0;
    await send(sendContext(), message);
    const text = JSON.stringify([logs, await sendEvents(workspaceId)]);
    for (const secret of [message.to[0]?.address ?? "", mailbox.address, "Northwind", "Priya"])
      expect(text).not.toContain(secret);
  });
});
